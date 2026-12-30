import type { z } from "zod";
import { hlcTime, type Clock } from "../lib/hlc";
import { DeviceStatus, Envelope, fromEnvelope, isEntityType, LogBatch, logPath, Snapshot, toEnvelope } from "./files";
import { docHlc, merge, recordLocal, type Conflict, type Doc, type EntityType } from "./merge";
import type { CloudFile, Transport } from "./transport/transport";

/** One entity as this device has it. */
export type Entry = { type: EntityType; doc: Doc };

/** What the expanded tables hold now: an entity's synced fields without `deleted` and `contentBase(s)`. */
export type Row = { type: EntityType; fields: Record<string, unknown> };

/** `isNew`: another device created it since this device started syncing (never true on a first sync). */
export type Applied = { id: string; type: EntityType; doc: Doc; conflict: Conflict | null; isNew?: boolean };

export type SyncState = {
  /** False until this device has loaded a snapshot (or found none). */
  started: boolean;
  nextSeq: number;
  /** Other device → last log batch applied. */
  read: Record<string, number>;
  lastStatusAt: number;
  lastSnapshotAt: number;
};

/** Local storage, injected so the engine runs without Tauri (tests use an in-memory one). */
export interface Store {
  rows(): Promise<Map<string, Row>>;
  entries(): Promise<Map<string, Entry>>;
  /** Saves new local versions and queues them for upload (one pending upload per entity). */
  saveLocal(changes: { id: string; envelope: Envelope; doc: Doc }[]): Promise<void>;
  /** Writes merged versions into the expanded tables and the entity copies; replaces pending uploads. */
  applyRemote(changes: Applied[]): Promise<void>;
  outbox(): Promise<Envelope[]>;
  /** Drops queued uploads that haven't changed since they were read. */
  sent(envelopes: Envelope[]): Promise<void>;
  state(): Promise<SyncState>;
  saveState(state: SyncState): Promise<void>;
}

type Sealable = { text: string; ad: string };

/** End-to-end encryption, injected: Rust does the crypto in the app, tests use a stand-in. */
export interface Cipher {
  /** "off": no keyring yet; "locked": encryption is on but this device doesn't hold the key. */
  status(): Promise<"off" | "ready" | "locked">;
  encrypt(items: Sealable[]): Promise<string[]>;
  /** Null for an item the key can't open (sealed with another key, or damaged). */
  decrypt(items: Sealable[]): Promise<(string | null)[]>;
}

/** Encryption is on and this device needs the passphrase. Nothing is uploaded until then. */
export class Locked extends Error {
  constructor() {
    super("locked");
  }
}

/** Ties a ciphertext to its entity, so storage can't move a payload to another one or flip `deleted`. */
const sealedFor = (e: Envelope) => `${e.id}|${e.type}|${e.deleted}`;

export type EngineOptions = {
  transport: Transport;
  store: Store;
  /** Leave out to sync in plain text (tests). */
  cipher?: Cipher;
  clock: Clock;
  deviceId: string;
  /** Read on every status write, so a rename shows on the other devices at the next sync. */
  deviceName: () => string;
  platform: string;
  now?: () => number;
};

const HOUR = 3_600_000;

const DAY = 24 * HOUR;

const ACTIVE_DAYS = 90;

/** Drive's multipart upload takes up to 5 MB; stay well below it. */
const MAX_BATCH_BYTES = 3_000_000;

/** Log batches downloaded at the same time. */
const PARALLEL_READS = 6;

const bytes = (s: string) => new TextEncoder().encode(s).length;

export function createEngine({
  transport,
  store,
  cipher,
  clock,
  deviceId,
  deviceName,
  platform,
  now = Date.now,
}: EngineOptions) {
  /** Turns local edits (anything the expanded tables hold that the entity copies don't) into new versions. */
  async function recordLocalChanges() {
    const [rows, entries, { started }] = await Promise.all([store.rows(), store.entries(), store.state()]);

    const changes: { id: string; envelope: Envelope; doc: Doc }[] = [];

    for (const id of new Set([...rows.keys(), ...entries.keys()])) {
      const row = rows.get(id);

      const entry = entries.get(id);

      const type = (row ?? entry)?.type;

      if (!type) {
        continue;
      }

      // A row that is gone means the entity was deleted for good: keep its last values in the tombstone.
      const { contentBase, contentBases, ...last } = entry?.doc.fields ?? {};

      const current = row ? { ...row.fields, deleted: false } : { ...last, deleted: true };

      // A device joining an account holds its own settings, defaults included. Stamped now, they would
      // replace the account's (templates too), so they wait until the account's have been pulled.
      if (type === "settings" && !entry && (firstRound || !started)) {
        continue;
      }

      const doc = recordLocal(type, entry?.doc ?? null, current, clock.now);

      if (doc) {
        changes.push({ id, envelope: toEnvelope(id, type, doc), doc });
      }
    }

    if (changes.length > 0) {
      await store.saveLocal(changes);
    }
  }

  /**
   * Says whether the tables may hold local edits since it was last asked (it resets on asking). The
   * scheduler answers from change events, so an idle round skips the full table scan; default: always.
   */
  let localChanged = () => true;

  /** recordLocalChanges, but only when something was edited since the last scan. */
  async function recordIfChanged() {
    if (localChanged()) {
      await recordLocalChanges();
    }
  }

  const status = async () => (cipher ? cipher.status() : "off");

  /** Encrypts payloads on the way out once encryption is on. The keyring itself stays readable. */
  async function seal(envelopes: Envelope[]): Promise<Envelope[]> {
    const todo = envelopes.filter((e) => !e.encrypted && e.type !== "keyring");

    if (!cipher || todo.length === 0 || (await status()) !== "ready") {
      return envelopes;
    }

    const sealed = await cipher.encrypt(todo.map((e) => ({ text: e.payload, ad: sealedFor(e) })));

    const byId = new Map(todo.map((e, i) => [e, { ...e, encrypted: true, payload: sealed[i] }]));

    return envelopes.map((e) => byId.get(e) ?? e);
  }

  /**
   * Decrypts what arrives. Throws Locked if something is encrypted and this device has no key. What the
   * key can't open is left out: trying again would fail the same way and block every later change. (Two
   * devices turned encryption on separately: the one whose key lost sends everything again on unlocking.)
   */
  async function unseal(envelopes: Envelope[]): Promise<Envelope[]> {
    const todo = envelopes.filter((e) => e.encrypted);

    if (todo.length === 0) {
      return envelopes;
    }

    if (!cipher || (await status()) !== "ready") {
      throw new Locked();
    }

    const plain = await cipher.decrypt(todo.map((e) => ({ text: e.payload, ad: sealedFor(e) })));

    const byId = new Map(todo.map((e, i) => [e, plain[i]]));

    return envelopes.flatMap((e) => {
      const payload = byId.get(e);

      if (payload === null) {
        skipped++;

        unreadable++;

        return [];
      }

      return payload === undefined ? [e] : [{ ...e, encrypted: false, payload }];
    });
  }

  async function push(state: SyncState) {
    const pending = await seal(await store.outbox());

    let batch: Envelope[] = [];

    let size = 0;

    const flush = async () => {
      if (batch.length === 0) {
        return;
      }

      const body = (seq: number): string =>
        JSON.stringify({ device_id: deviceId, seq, created_at: now(), changes: batch } satisfies LogBatch);

      // A taken number means an earlier upload under it landed but its reply was lost. That batch may
      // hold fewer changes than this one, so send this one under the next number (merging the changes
      // it repeats again is harmless).
      for (;;) {
        const path = logPath(deviceId, state.nextSeq);

        const created = folder.has(path) ? "exists" : await transport.create(path, body(state.nextSeq));

        if (created !== "exists") {
          folder.set(path, created);

          break;
        }

        state.nextSeq++;
      }

      await store.sent(batch);

      state.nextSeq++;

      await store.saveState(state);

      batch = [];

      size = 0;
    };

    for (const envelope of pending) {
      const n = bytes(JSON.stringify(envelope));

      if (size + n > MAX_BATCH_BYTES) {
        await flush();
      }

      batch.push(envelope);

      size += n;
    }

    await flush();
  }

  /**
   * The app folder by path: listed once at the start of a round (one request), then kept up to date
   * with this device's own writes, so files are read and written by id without looking names up.
   */
  let folder = new Map<string, CloudFile>();

  /** By path; of two files with one name (a lost reply), the newer one, as the listing is oldest first. */
  const byPath = (files: CloudFile[]) => new Map(files.map((f) => [f.path, f]));

  /** Names directly inside `dir`: files, or the "folders" of deeper paths. */
  function namesIn(dir: string, files = folder): string[] {
    const prefix = `${dir}/`;

    const names = [...files.keys()]
      .filter((p) => p.startsWith(prefix))
      .map((p) => p.slice(prefix.length).split("/")[0]);

    return [...new Set(names)];
  }

  async function readPath(path: string) {
    const file = folder.get(path);

    return file ? transport.read(file.id) : null;
  }

  async function putPath(path: string, body: string) {
    folder.set(path, await transport.put(path, body, folder.get(path)?.id));
  }

  /** Files and envelopes this round could not read (damaged, or from a newer app version). */
  let skipped = 0;

  /** Of those, envelopes this device's key can't open. */
  let unreadable = 0;

  /** This round is the device's first: everything it pulls is the existing notes, not new ones. */
  let firstRound = false;

  /** The parsed file, or null if it is missing or damaged; a damaged one is counted and skipped. */
  function parsed<T>(schema: z.ZodType<T>, text: string | null): T | null {
    if (text === null) {
      return null;
    }

    try {
      return schema.parse(JSON.parse(text));
    } catch {
      skipped++;

      return null;
    }
  }

  async function apply(envelopes: Envelope[]): Promise<number> {
    // The keyring goes first: it is what unlocks the rest (and a locked device needs it to ask).
    const keyrings = envelopes.filter((e) => e.type === "keyring");

    if (keyrings.length > 0 && keyrings.length < envelopes.length) {
      return (await apply(keyrings)) + (await apply(envelopes.filter((e) => e.type !== "keyring")));
    }

    // Edits saved since the round started (it spent seconds on the network) become versions first, so
    // the merge sees them instead of overwriting them.
    await recordIfChanged();

    const entries = await store.entries();

    const applied = new Map<string, Applied>();

    for (const envelope of await unseal(envelopes)) {
      // Types from a newer app version, and payloads that don't parse, are skipped, not fatal.
      if (!isEntityType(envelope.type)) {
        skipped++;

        continue;
      }

      const type = envelope.type;

      let remote: Doc;

      try {
        remote = fromEnvelope({ ...envelope, type });
      } catch {
        skipped++;

        continue;
      }

      clock.see(envelope.hlc);

      const local = applied.get(envelope.id)?.doc ?? entries.get(envelope.id)?.doc ?? null;

      const { doc, conflict } = merge(type, local, remote);

      if (JSON.stringify(doc) !== JSON.stringify(local)) {
        applied.set(envelope.id, {
          id: envelope.id,
          type,
          doc,
          conflict: conflict ?? applied.get(envelope.id)?.conflict ?? null,
          isNew: !firstRound && !entries.has(envelope.id),
        });
      }
    }

    // A note deleted for good on one device but edited later on another comes back (losing the edit
    // would be worse). This is a new local change with a fresh clock, not a merge rule, so devices on an
    // older app version, whose merge still says "deleted", take it as well.
    const revived: Applied[] = [];

    for (const change of applied.values()) {
      const { deleted, contentBase, contentBases, ...fields } = change.doc.fields;

      const deletedAt = change.doc.clocks.deleted ?? "";

      const editedLater = Object.entries(change.doc.clocks).some(([key, c]) => key !== "deleted" && c > deletedAt);

      if (change.type === "note" && deleted === true && editedLater) {
        change.doc = recordLocal("note", change.doc, { ...fields, deleted: false }, clock.now) ?? change.doc;

        revived.push(change);
      }
    }

    if (applied.size > 0) {
      await store.applyRemote([...applied.values()]);
    }

    if (revived.length > 0) {
      await store.saveLocal(revived.map(({ id, type, doc }) => ({ id, envelope: toEnvelope(id, type, doc), doc })));
    }

    return applied.size;
  }

  /** A device's log batch numbers on storage, oldest first. */
  function seqsOf(device: string) {
    return namesIn(`log/${device}`)
      .map((name) => Number(name.replace(".json", "")))
      .filter((seq) => Number.isInteger(seq) && seq > 0)
      .sort((x, y) => x - y);
  }

  async function readSnapshot(device: string) {
    return parsed(Snapshot, await readPath(`snapshots/${device}.json`));
  }

  /** A new device starts from the newest snapshot instead of reading every log from the start. */
  async function start(state: SyncState) {
    const own = await readSnapshot(deviceId);

    // Batch numbers this device id already used (its state was reset, e.g. signed in again): never reuse
    // one, so other devices never skip a batch as already read.
    const ownSeq = Math.max(seqsOf(deviceId).at(-1) ?? 0, own?.seq ?? 0);

    state.nextSeq = Math.max(state.nextSeq, ownSeq + 1);

    // Only the newest snapshot is downloaded (they can be megabytes); an older one if it can't be read.
    const snapshots = [...folder.values()]
      .filter((f) => f.path.startsWith("snapshots/"))
      .sort((x, y) => y.modifiedAt - x.modifiedAt);

    for (const file of snapshots) {
      const snapshot =
        file.path === `snapshots/${deviceId}.json` ? own : parsed(Snapshot, await transport.read(file.id));

      if (!snapshot) {
        continue;
      }

      const before = unreadable;

      await apply(snapshot.entities);

      // Its read vector only counts if all of it could be read, or the logs with the rest would be skipped.
      if (unreadable === before) {
        state.read = { ...snapshot.read, [snapshot.device_id]: snapshot.seq };

        delete state.read[deviceId];

        break;
      }
    }

    state.started = true;

    await store.saveState(state);
  }

  async function pull(state: SyncState) {
    let changed = 0;

    let locked = false;

    for (const other of namesIn("log")) {
      if (other === deviceId) {
        continue;
      }

      const seqs = seqsOf(other);

      let from = (state.read[other] ?? 0) + 1;

      let caughtUp: Snapshot | null = null;

      // The batches this device still needs were cleaned up (it was away over 90 days, or started from
      // an older snapshot): the other device's snapshot holds everything up to its seq.
      if (seqs.length > 0 && seqs[0] > from) {
        caughtUp = await readSnapshot(other);

        from = caughtUp ? caughtUp.seq + 1 : seqs[0];
      }

      const batches: LogBatch[] = [];

      let last = from - 1;

      // Read this device's batches in order; a missing one ends the run until the next pull. A damaged
      // one is skipped for good: reading it again would fail the same way and block every later batch.
      const wanted: number[] = [];

      for (let seq = from; seqs.includes(seq); seq++) {
        wanted.push(seq);
      }

      download: for (let i = 0; i < wanted.length; i += PARALLEL_READS) {
        const group = wanted.slice(i, i + PARALLEL_READS);

        const texts = await Promise.all(group.map((seq) => readPath(logPath(other, seq))));

        for (const [j, text] of texts.entries()) {
          if (text === null) {
            break download;
          }

          const batch = parsed(LogBatch, text);

          if (batch) {
            batches.push(batch);
          }

          last = group[j];
        }
      }

      if (last < from && !caughtUp) {
        continue;
      }

      try {
        changed += await apply([...(caughtUp?.entities ?? []), ...batches.flatMap((b) => b.changes)]);
      } catch (e) {
        // Keep reading the other devices: one of them may hold the keyring this device still needs.
        if (!(e instanceof Locked)) {
          throw e;
        }

        locked = true;

        continue;
      }

      // Saved after applying: a crash in between only means the same (idempotent) work is redone.
      state.read[other] = last;

      await store.saveState(state);
    }

    if (locked) {
      throw new Locked();
    }

    return changed;
  }

  /** Status files read so far, by file id, with the modified time they were read at. */
  const statuses = new Map<string, { modifiedAt: number; status: DeviceStatus | null }>();

  /** Every device's status file in `files` that parses (this one included); unchanged ones aren't read again. */
  async function devicesIn(files: Map<string, CloudFile>): Promise<DeviceStatus[]> {
    const found: DeviceStatus[] = [];

    for (const name of namesIn("devices", files)) {
      const file = files.get(`devices/${name}`);

      if (!file) {
        continue;
      }

      // This device knows what it wrote; no need to read it back.
      if (written && name === `${deviceId}.json`) {
        found.push(written);

        continue;
      }

      let known = statuses.get(file.id);

      if (known?.modifiedAt !== file.modifiedAt) {
        known = { modifiedAt: file.modifiedAt, status: parsed(DeviceStatus, await transport.read(file.id)) };

        statuses.set(file.id, known);
      }

      if (known.status) {
        found.push(known.status);
      }
    }

    return found;
  }

  /** What this device last wrote to its status file (nothing yet this run). */
  let written: DeviceStatus | null = null;

  async function writeStatus(state: SyncState) {
    const status: DeviceStatus = {
      device_id: deviceId,
      name: deviceName(),
      platform,
      last_seen_at: now(),
      read: { ...state.read },
    };

    await putPath(`devices/${deviceId}.json`, JSON.stringify(status));

    written = status;

    state.lastStatusAt = now();
  }

  /** Daily: write own snapshot, then delete own log batches every active device has read. */
  async function snapshotAndCleanUp(state: SyncState) {
    const entries = await store.entries();

    const seq = state.nextSeq - 1;

    // A delete is left out once every active device has had time to see it (90 days) and no log batch
    // that could still hold the live entity remains: then a new device can't get the entity from
    // anywhere, so it needs no tombstone. (Tombstones keep the last values, so they aren't small.)
    const logTimes = [...folder.values()].filter((f) => f.path.startsWith("log/")).map((f) => f.modifiedAt);

    const forgetBefore = Math.min(now() - ACTIVE_DAYS * DAY, ...logTimes);

    const kept = [...entries].filter(
      ([, e]) => !(e.doc.fields.deleted === true && hlcTime(docHlc(e.doc)) < forgetBefore),
    );

    const snapshot: Snapshot = {
      device_id: deviceId,
      created_at: now(),
      seq,
      read: state.read,
      entities: await seal(kept.map(([id, e]) => toEnvelope(id, e.type, e.doc))),
    };

    await putPath(`snapshots/${deviceId}.json`, JSON.stringify(snapshot));

    state.lastSnapshotAt = now();

    // The newest batch always stays, so a device that fell behind sees the gap and catches up (pull).
    let keepAfter = seq - 1;

    for (const status of await devicesIn(folder)) {
      if (status.device_id !== deviceId && status.last_seen_at > now() - ACTIVE_DAYS * DAY) {
        keepAfter = Math.min(keepAfter, status.read[deviceId] ?? 0);
      }
    }

    for (const seq of seqsOf(deviceId)) {
      const file = folder.get(logPath(deviceId, seq));

      if (file && seq <= keepAfter) {
        await transport.remove(file.id);

        folder.delete(file.path);
      }
    }
  }

  /** Queues every entity for upload again. */
  async function requeueAll() {
    await recordLocalChanges();

    const entries = await store.entries();

    await store.saveLocal([...entries].map(([id, e]) => ({ id, envelope: toEnvelope(id, e.type, e.doc), doc: e.doc })));
  }

  /** The round before this one, in this run, went through. */
  let trusted = false;

  async function round(options: {
    localChanged?: () => boolean;
  }): Promise<{ pulled: number; skipped: number; devices: DeviceStatus[] }> {
    skipped = 0;

    unreadable = 0;

    localChanged = options.localChanged ?? (() => true);

    const state = await store.state();

    firstRound = !state.started;

    await recordIfChanged();

    const early = trusted && state.started && (await status()) !== "locked";

    trusted = false;

    // Uploading doesn't need the listing, so an edit goes up first. Not on a run's first round or after
    // a failed one: the listing may then show batch numbers this device doesn't know it used.
    if (early) {
      await push(state);
    }

    folder = byPath(await transport.list());

    // Before the first push, so this device's own edits are merged onto the snapshot, not under it.
    if (!state.started) {
      await start(state);
    } else if (state.lastStatusAt > 0 && !folder.has(`devices/${deviceId}.json`)) {
      // This device wrote its status file before and it's gone: the app's Drive folder was deleted
      // (Drive → Settings → Manage apps). Upload everything again from here, under new batch numbers
      // (the old ones may still be in other devices' read vectors), and write a new snapshot.
      await requeueAll();

      state.lastStatusAt = 0;

      state.lastSnapshotAt = 0;
    }

    // Encryption is on but this device can't encrypt: upload nothing rather than plain text.
    if ((await status()) === "locked") {
      throw new Locked();
    }

    await push(state);

    const pulled = await pull(state);

    // The account had no settings: this device's become the account's.
    if (firstRound) {
      firstRound = false;

      await recordLocalChanges();

      await push(state);
    }

    // Not after every pull: `read` only tells the others which batches they may clean up, once a day.
    if (now() - state.lastStatusAt > HOUR || deviceName() !== written?.name) {
      await writeStatus(state);
    }

    if (now() - state.lastSnapshotAt > DAY && (await store.outbox()).length === 0) {
      await snapshotAndCleanUp(state);
    }

    await store.saveState(state);

    // Usually no request: status files are read again only when they changed.
    const devices = await devicesIn(folder);

    // If this fails, the next upload just takes more requests.
    await transport.prepare?.().catch(() => undefined);

    trusted = true;

    return { pulled, skipped, devices };
  }

  let last: Promise<unknown> = Promise.resolve();

  /** Runs one job at a time: two at once would overwrite each other's saved state. */
  function alone<T>(job: () => Promise<T>): Promise<T> {
    const run = last.then(job);

    last = run.catch(() => undefined);

    return run;
  }

  return {
    recordLocalChanges,

    /** Every device's status file (for Settings): one listing, and only changed files are read. */
    devices: async () => devicesIn(byPath(await transport.list())),

    /**
     * After encryption is turned on or unlocked here: queue every entity again (it goes up
     * encrypted) and rewrite this device's snapshot soon, replacing its plain-text copy.
     */
    encryptAll: () =>
      alone(async () => {
        await requeueAll();

        const state = await store.state();

        state.lastSnapshotAt = 0;

        await store.saveState(state);
      }),

    /** One full round: record local edits, upload them, read other devices' changes, housekeeping. */
    sync: (options: { localChanged?: () => boolean } = {}) => alone(() => round(options)),
  };
}
