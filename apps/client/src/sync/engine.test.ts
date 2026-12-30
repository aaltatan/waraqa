import { describe, expect, it } from "vitest";
import { createClock } from "../lib/hlc";
import {
  createEngine,
  Locked,
  type Applied,
  type Cipher,
  type Entry,
  type Row,
  type Store,
  type SyncState,
} from "./engine";
import { logPath, toEnvelope, type Envelope } from "./files";
import type { EntityType } from "./merge";
import { memoryTransport } from "./transport/transport";

function memoryStore() {
  const rows = new Map<string, Row>();

  const entries = new Map<string, Entry>();

  const outbox = new Map<string, Envelope>();

  const conflicts: Applied[] = [];

  let state: SyncState = { started: false, nextSeq: 1, read: {}, lastStatusAt: 0, lastSnapshotAt: 0 };

  const store: Store = {
    rows: async () => new Map(rows),
    entries: async () => new Map(entries),
    async saveLocal(changes) {
      for (const c of changes) {
        entries.set(c.id, { type: c.envelope.type as EntityType, doc: c.doc });

        outbox.set(c.id, c.envelope);
      }
    },
    async applyRemote(changes) {
      for (const c of changes) {
        entries.set(c.id, { type: c.type, doc: c.doc });

        if (outbox.has(c.id)) {
          outbox.set(c.id, toEnvelope(c.id, c.type, c.doc));
        }

        const { deleted, contentBase, contentBases, ...fields } = c.doc.fields;

        if (deleted) {
          rows.delete(c.id);
        } else {
          rows.set(c.id, { type: c.type, fields });
        }

        if (c.conflict) {
          conflicts.push(c);
        }
      }
    },
    outbox: async () => [...outbox.values()],
    async sent(envelopes) {
      for (const e of envelopes) {
        if (outbox.get(e.id)?.hlc === e.hlc) {
          outbox.delete(e.id);
        }
      }
    },
    state: async () => structuredClone(state),
    saveState: async (s) => void (state = structuredClone(s)),
  };

  return { store, rows, conflicts };
}

const note = (content: string, color = "yellow") => ({
  type: "note" as const,
  fields: {
    title: content,
    content,
    contentText: content,
    color,
    textColor: null,
    fontFamily: "Segoe UI",
    fontSize: 14,
    groupId: null,
    pinned: false,
    archivedAt: null,
    trashedAt: null,
    createdAt: 1,
    updatedAt: 1,
  },
});

function world() {
  let time = 1_000_000;

  const cloud = memoryTransport(new Map(), () => time);

  const device = (id: string, name = { value: id }) => {
    const local = memoryStore();

    // Stand-in for the Rust cipher: "ready" when this device holds the keyring row's key.
    const keys = { held: null as string | null };

    const cipher: Cipher = {
      async status() {
        const keyring = local.rows.get("keyring")?.fields.keyring;

        return keyring === undefined ? "off" : keyring === keys.held ? "ready" : "locked";
      },
      encrypt: async (items) => items.map((i) => `enc:${i.ad}:${[...i.text].reverse().join("")}`),
      async decrypt(items) {
        return items.map((i) => {
          if (!i.text.startsWith(`enc:${i.ad}:`)) {
            return null;
          }

          return [...i.text.slice(`enc:${i.ad}:`.length)].reverse().join("");
        });
      },
    };

    const engine = createEngine({
      transport: cloud,
      store: local.store,
      cipher,
      clock: createClock(id, () => time),
      deviceId: id,
      deviceName: () => name.value,
      platform: "test",
      now: () => time,
    });

    return { ...local, engine, keys, name };
  };

  return { cloud, device, tick: (ms: number) => (time += ms) };
}

const A = "019a0000-0000-7000-8000-00000000000a";

const B = "019a0000-0000-7000-8000-00000000000b";

const C = "019a0000-0000-7000-8000-00000000000c";

const visible = (rows: Map<string, Row>) => Object.fromEntries([...rows].sort(([x], [y]) => x.localeCompare(y)));

describe("sync engine", () => {
  it("copies a new note to another device", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    a.rows.set("n1", note("hello"));

    await a.engine.sync();

    const { pulled } = await b.engine.sync();

    expect(pulled).toBe(1);

    expect(visible(b.rows)).toEqual(visible(a.rows));

    expect(w.cloud.files.has("log/" + A + "/0000000001.json")).toBe(true);
  });

  it("marks notes another device created as new, but not edits or a first sync's notes", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    const created: string[] = [];

    const { applyRemote } = b.store;

    b.store.applyRemote = async (changes) => {
      created.push(...changes.filter((c) => c.isNew).map((c) => c.id));

      return applyRemote(changes);
    };

    a.rows.set("old", note("there before B joined"));

    await a.engine.sync();

    // B's first sync: the existing note isn't new to the user.
    await b.engine.sync();

    expect(created).toEqual([]);

    a.rows.set("old", note("edited"));

    a.rows.set("n2", note("fresh"));

    w.tick(1000);

    await a.engine.sync();

    await b.engine.sync();

    expect(created).toEqual(["n2"]);
  });

  it("lists the app folder once per round, and reads nothing when nothing changed", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    const c = w.device(C);

    a.rows.set("n1", note("one"));

    await a.engine.sync();

    await b.engine.sync();

    await c.engine.sync();

    // B reads C's new status file once; after that nothing changed.
    await b.engine.sync();

    const calls = { list: 0, read: 0 };

    const { list, read } = w.cloud;

    w.cloud.list = async () => (calls.list++, list());

    w.cloud.read = async (id) => (calls.read++, read(id));

    const round = async (run: () => Promise<unknown>) => {
      calls.list = 0;

      calls.read = 0;

      await run();

      return { ...calls };
    };

    // Quiet: one listing, no reads.
    expect(await round(() => b.engine.sync())).toEqual({ list: 1, read: 0 });

    // Pushing a change: still one listing.
    b.rows.set("n2", note("two"));

    expect((await round(() => b.engine.sync())).list).toBe(1);

    // A day later the round also writes a snapshot and cleans up: still one listing.
    w.tick(2 * 24 * 3_600_000);

    expect((await round(() => a.engine.sync())).list).toBe(1);

    // The device list reads only status files that changed since it last read them.
    await a.engine.devices();

    expect((await round(() => a.engine.devices())).read).toBe(0);
  });

  it("converges after concurrent edits, keeping the losing body as a conflict", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    a.rows.set("n1", note("base"));

    await a.engine.sync();

    await b.engine.sync();

    w.tick(10);

    a.rows.set("n1", note("from A", "pink"));

    b.rows.set("n1", note("from B"));

    await a.engine.sync();

    await b.engine.sync();

    await a.engine.sync();

    expect(visible(a.rows)).toEqual(visible(b.rows));

    expect(a.rows.get("n1")?.fields.color).toBe("pink");

    expect(a.conflicts.length + b.conflicts.length).toBeGreaterThan(0);
  });

  it("still uploads a change made after an upload whose reply was lost", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    const create = w.cloud.create;

    let lose = true;

    // The batch lands on Drive, but the reply never comes back.
    w.cloud.create = async (path, body) => {
      const result = await create(path, body);

      if (lose && path.startsWith(`log/${A}/`)) {
        lose = false;

        throw new Error("timeout");
      }

      return result;
    };

    a.rows.set("n1", note("one"));

    await expect(a.engine.sync()).rejects.toThrow("timeout");

    a.rows.set("n2", note("two"));

    await a.engine.sync();

    await b.engine.sync();

    expect(b.rows.has("n1")).toBe(true);

    expect(b.rows.has("n2")).toBe(true);

    expect(w.cloud.files.has(logPath(A, 2))).toBe(true);
  });

  it("keeps an edit made while the round was downloading another device's changes", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    a.rows.set("n1", note("base"));

    await a.engine.sync();

    await b.engine.sync();

    w.tick(10);

    b.rows.set("n1", note("base", "pink"));

    await b.engine.sync();

    const read = w.cloud.read;

    // A saves a new body after its round started, before B's batch is applied.
    w.cloud.read = async (path) => {
      if (path.startsWith(`log/${B}/`) && a.rows.get("n1")?.fields.content === "base") {
        w.tick(10);

        a.rows.set("n1", note("typed on A", "pink"));
      }

      return read(path);
    };

    await a.engine.sync();

    expect(a.rows.get("n1")?.fields.content).toBe("typed on A");

    await a.engine.sync();

    await b.engine.sync();

    expect(b.rows.get("n1")?.fields).toEqual(a.rows.get("n1")?.fields);

    expect(b.rows.get("n1")?.fields.color).toBe("pink");
  });

  it("passes a permanent delete on as a tombstone", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    a.rows.set("n1", note("bye"));

    await a.engine.sync();

    await b.engine.sync();

    a.rows.delete("n1");

    await a.engine.sync();

    await b.engine.sync();

    expect(b.rows.has("n1")).toBe(false);
  });

  it("takes a note kept on one device off the others, and sends it again once it syncs again", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    a.rows.set("n1", note("private"));

    await a.engine.sync();

    await b.engine.sync();

    // "Keep on this device" hides the note from the store's rows (store.ts SYNCED_ONLY).
    const kept = a.rows.get("n1");

    a.rows.delete("n1");

    w.tick(1000);

    await a.engine.sync();

    await b.engine.sync();

    expect(b.rows.has("n1")).toBe(false);

    a.rows.set("n1", { type: "note", fields: { ...note("private").fields, ...kept?.fields, content: "edited" } });

    w.tick(1000);

    await a.engine.sync();

    await b.engine.sync();

    expect(b.rows.get("n1")?.fields.content).toBe("edited");

    expect(b.rows.get("n1")?.fields.title).toBe("private");
  });

  it("brings back a note deleted on one device but edited later on another", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    a.rows.set("n1", note("first"));

    await a.engine.sync();

    await b.engine.sync();

    w.tick(10);

    a.rows.delete("n1");

    await a.engine.sync();

    // B hasn't heard of the delete yet and keeps writing.
    w.tick(10);

    b.rows.set("n1", note("written later on B"));

    await b.engine.sync();

    await a.engine.sync();

    await b.engine.sync();

    expect(a.rows.get("n1")?.fields.content).toBe("written later on B");

    expect(b.rows.get("n1")?.fields.content).toBe("written later on B");

    // Settled: more rounds change nothing.
    await a.engine.sync();

    await b.engine.sync();

    expect(visible(a.rows)).toEqual(visible(b.rows));

    expect(a.rows.has("n1")).toBe(true);
  });

  it("still deletes a note whose last edit came before the delete", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    a.rows.set("n1", note("first"));

    await a.engine.sync();

    await b.engine.sync();

    w.tick(10);

    b.rows.set("n1", note("edited on B"));

    // Recorded at once (each round records edits before it goes online), but not uploaded yet.
    await b.engine.recordLocalChanges();

    w.tick(10);

    a.rows.delete("n1");

    await a.engine.sync();

    await b.engine.sync();

    await a.engine.sync();

    expect(a.rows.has("n1")).toBe(false);

    expect(b.rows.has("n1")).toBe(false);
  });

  it("uploads everything again after the app's Drive folder was deleted", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    // Real clocks are far past "0 = never written"; so is this one.
    w.tick(2 * 24 * 3_600_000);

    a.rows.set("n1", note("from A"));

    b.rows.set("n2", note("from B"));

    await a.engine.sync();

    await b.engine.sync();

    await a.engine.sync();

    // The user removed the app's data in Drive → Settings → Manage apps.
    w.cloud.files.clear();

    await a.engine.sync();

    await b.engine.sync();

    expect(w.cloud.files.has(`devices/${A}.json`)).toBe(true);

    const c = w.device(C);

    await c.engine.sync();

    expect(visible(c.rows)).toEqual(visible(a.rows));

    expect(c.rows.has("n1") && c.rows.has("n2")).toBe(true);
  });

  it("drops old deletes from its snapshot once no log batch could still bring the note back", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    const day = 24 * 3_600_000;

    w.tick(2 * day);

    a.rows.set("n1", note("gone soon"));

    a.rows.set("n2", note("stays"));

    await a.engine.sync();

    await b.engine.sync();

    a.rows.delete("n1");

    await a.engine.sync();

    await b.engine.sync();

    // Over 90 days later A writes again; its next daily rounds clean up the old batches, then drop the tombstone.
    w.tick(100 * day);

    a.rows.set("n3", note("new"));

    await a.engine.sync();

    w.tick(2 * day);

    await a.engine.sync();

    w.tick(2 * day);

    await a.engine.sync();

    const snapshot = w.cloud.files.get(`snapshots/${A}.json`) ?? "";

    expect(snapshot).not.toContain('"id":"n1"');

    expect(snapshot).toContain('"id":"n2"');

    const c = w.device(C);

    await c.engine.sync();

    expect(c.rows.has("n1")).toBe(false);

    expect(visible(c.rows)).toEqual(visible(a.rows));
  });

  it("keeps an old delete while a log batch that may hold the live note is still on storage", async () => {
    const w = world();

    const a = w.device(A);

    const d = w.device("019a0000-0000-7000-8000-00000000000d");

    const day = 24 * 3_600_000;

    w.tick(2 * day);

    // D wrote the note long ago and went away; its batch stays (only D cleans up its own files).
    d.rows.set("n1", note("from D"));

    await d.engine.sync();

    await a.engine.sync();

    a.rows.delete("n1");

    await a.engine.sync();

    w.tick(100 * day);

    a.rows.set("n2", note("new"));

    await a.engine.sync();

    w.tick(2 * day);

    await a.engine.sync();

    expect(w.cloud.files.get(`snapshots/${A}.json`)).toContain('"id":"n1"');
  });

  it("cleans up read logs, and a new device starts from the snapshot", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    a.rows.set("n1", note("one"));

    a.rows.set("n2", note("two"));

    await a.engine.sync();

    await b.engine.sync();

    w.tick(2 * 24 * 3_600_000);

    a.rows.set("n3", note("three"));

    await a.engine.sync();

    await b.engine.sync();

    w.tick(2 * 24 * 3_600_000);

    await a.engine.sync();

    // Only the newest batch stays (it shows a device that fell behind that it missed some).
    expect([...w.cloud.files.keys()].filter((p) => p.startsWith(`log/${A}/`))).toEqual([logPath(A, 2)]);

    const c = w.device(C);

    await c.engine.sync();

    expect(visible(c.rows)).toEqual(visible(a.rows));
  });

  it("keeps notes out of cloud storage in plain text once encryption is on; a locked device uploads nothing", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    w.tick(2 * 24 * 3_600_000);

    a.rows.set("n1", note("secret plan"));

    await a.engine.sync();

    // A turns encryption on.
    a.rows.set("keyring", { type: "keyring", fields: { keyring: "K1" } });

    a.keys.held = "K1";

    await a.engine.encryptAll();

    await a.engine.sync();

    const text = (path: string) => w.cloud.files.get(path) ?? "";

    // The snapshot was rewritten encrypted, and (no other device yet) the plain-text log was cleaned up.
    expect([...w.cloud.files.values()].filter((body) => body.includes("secret plan"))).toEqual([]);

    expect(text(`snapshots/${A}.json`)).toContain("K1");

    // B has no key yet: it learns that encryption is on and stops, without uploading its own note.
    b.rows.set("n2", note("private on B"));

    await expect(b.engine.sync()).rejects.toThrow(Locked);

    expect(b.rows.get("keyring")?.fields.keyring).toBe("K1");

    expect([...w.cloud.files.keys()].some((p) => p.startsWith(`log/${B}/`))).toBe(false);

    // After the passphrase, B gets A's notes and sends its own, encrypted.
    b.keys.held = "K1";

    await b.engine.encryptAll();

    await b.engine.sync();

    expect(b.rows.get("n1")?.fields.content).toBe("secret plan");

    for (const [path, body] of w.cloud.files) {
      if (path.startsWith(`log/${B}/`)) {
        expect(body).not.toContain("private on B");
      }
    }

    await a.engine.sync();

    expect(visible(a.rows)).toEqual(visible(b.rows));
  });

  it("lists every device's status, skips a damaged file, and writes a new name at the next round", async () => {
    const w = world();

    const a = w.device(A, { value: "Laptop" });

    const b = w.device(B);

    await a.engine.sync();

    await b.engine.sync();

    w.cloud.files.set("devices/junk.json", "{}");

    const names = async () => (await b.engine.devices()).map((d) => d.name).sort();

    expect(await names()).toEqual([B, "Laptop"]);

    a.name.value = "Office PC";

    await a.engine.sync();

    expect(await names()).toEqual([B, "Office PC"]);
  });

  it("keeps delivering changes after this device's sync state was reset (same id, e.g. signed in again)", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    a.rows.set("n1", note("one"));

    await a.engine.sync();

    await b.engine.sync();

    // Same device id, but nothing remembered about the cloud: it must not reuse batch numbers already on Drive.
    const again = w.device(A);

    again.rows.set("n1", note("one"));

    again.rows.set("n2", note("two"));

    w.tick(1000);

    await again.engine.sync();

    await b.engine.sync();

    expect(b.rows.has("n2")).toBe(true);
  });

  it("skips a damaged batch and an unknown entity type instead of stopping every later pull", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    // Batch 1 doesn't parse; batch 2 holds a type from a newer app version next to a note.
    w.cloud.files.set(logPath(B, 1), '{"garbage":');

    const n1 = toEnvelope("n1", "note", {
      fields: { ...note("fine").fields, contentBase: null, deleted: false },
      clocks: { content: "0000001000000-0000-b" },
    });

    const sticker = { ...n1, id: "s1", type: "sticker", payload: "{}" };

    w.cloud.files.set(logPath(B, 2), JSON.stringify({ device_id: B, seq: 2, created_at: 1, changes: [sticker, n1] }));

    const { skipped } = await a.engine.sync();

    expect(skipped).toBe(2);

    expect(a.rows.get("n1")?.fields.content).toBe("fine");

    // Read past both, so the next round doesn't trip over them again.
    b.rows.set("n2", note("later"));

    await b.engine.sync();

    expect((await a.engine.sync()).skipped).toBe(0);

    expect(a.rows.has("n2")).toBe(true);
  });

  it("catches up from the snapshot when the log batches it still needs were cleaned up", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    a.rows.set("n1", note("one"));

    await a.engine.sync();

    await b.engine.sync();

    // B is away for longer than 90 days: A no longer waits for it and deletes batches B hasn't read.
    w.tick(100 * 24 * 3_600_000);

    a.rows.set("n2", note("two"));

    await a.engine.sync();

    w.tick(1000);

    a.rows.set("n3", note("three"));

    await a.engine.sync();

    w.tick(2 * 24 * 3_600_000);

    await a.engine.sync();

    expect([...w.cloud.files.keys()].filter((p) => p.startsWith(`log/${A}/`))).toEqual([logPath(A, 3)]);

    await b.engine.sync();

    expect(visible(b.rows)).toEqual(visible(a.rows));

    // And it keeps reading A's new batches after that.
    a.rows.set("n4", note("four"));

    await a.engine.sync();

    await b.engine.sync();

    expect(b.rows.has("n4")).toBe(true);
  });

  it("scans the tables only when told something changed, and never loses an edit", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    // The first round always scans once more, after pulling the account's settings.
    await a.engine.sync();

    let scans = 0;

    const rows = a.store.rows;

    a.store.rows = () => {
      scans++;

      return rows();
    };

    let dirty = false;

    const localChanged = () => {
      const was = dirty;

      dirty = false;

      return was;
    };

    // Idle round: no scan.
    await a.engine.sync({ localChanged });

    expect(scans).toBe(0);

    // An edit without its change event stays local...
    a.rows.set("n1", note("one"));

    await a.engine.sync({ localChanged });

    await b.engine.sync();

    expect(b.rows.has("n1")).toBe(false);

    // ...and goes up with the next round that is told about a change (event or periodic full scan).
    dirty = true;

    await a.engine.sync({ localChanged });

    await b.engine.sync();

    expect(scans).toBe(1);

    expect(b.rows.get("n1")).toEqual(a.rows.get("n1"));
  });

  it("takes the account's settings over a new device's own, and keeps later edits", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    const settings = (fields: Record<string, unknown>) => ({ type: "settings" as const, fields });

    a.rows.set("settings", settings({ language: "en", templates: ["mine"] }));

    await a.engine.sync();

    // B was set up before signing in, so it holds a full row of defaults, stamped later than A's.
    w.tick(5_000);

    b.rows.set("settings", settings({ language: "ar", templates: [] }));

    await b.engine.sync();

    await a.engine.sync();

    expect(a.rows.get("settings")?.fields).toEqual({ language: "en", templates: ["mine"] });

    expect(b.rows.get("settings")?.fields).toEqual({ language: "en", templates: ["mine"] });

    b.rows.set("settings", settings({ language: "ar", templates: ["mine"] }));

    await b.engine.sync();

    await a.engine.sync();

    expect(a.rows.get("settings")?.fields).toEqual({ language: "ar", templates: ["mine"] });
  });

  it("replaces the plain-text snapshot when encryption is turned on while a round runs", async () => {
    const w = world();

    const a = w.device(A);

    // Past the first day, so the daily snapshot is due.
    w.tick(2 * 86_400_000);

    a.rows.set("n1", note("secret text"));

    await a.engine.sync();

    const snapshot = () => w.cloud.files.get(`snapshots/${A}.json`) ?? "";

    expect(snapshot()).toContain("secret text");

    const { create } = w.cloud;

    let encrypting: Promise<void> | undefined;

    w.cloud.create = async (path, body) => {
      if (!encrypting) {
        a.keys.held = "k";

        a.rows.set("keyring", { type: "keyring", fields: { keyring: "k" } });

        encrypting = a.engine.encryptAll();

        // A slow upload: time for encryptAll to run in the middle of this round, if nothing stops it.
        await new Promise((resolve) => setTimeout(resolve, 5));
      }

      return create(path, body);
    };

    a.rows.set("n2", note("other"));

    await a.engine.sync();

    await encrypting;

    await a.engine.sync();

    expect(snapshot()).toContain('"encrypted":true');

    expect(snapshot()).not.toContain("secret text");
  });

  it("skips a payload it can't decrypt instead of stopping every later pull", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    for (const d of [a, b]) {
      d.keys.held = "k";

      d.rows.set("keyring", { type: "keyring", fields: { keyring: "k" } });
    }

    await a.engine.sync();

    await b.engine.sync();

    w.tick(1_000);

    a.rows.set("n1", note("sealed with another key"));

    a.rows.set("n2", note("fine"));

    await a.engine.sync();

    const path = [...w.cloud.files.keys()].filter((p) => p.startsWith(`log/${A}`)).at(-1) ?? "";

    w.cloud.files.set(path, (w.cloud.files.get(path) ?? "").replace("enc:n1", "enc:other-key"));

    expect((await b.engine.sync()).skipped).toBe(1);

    expect(b.rows.has("n1")).toBe(false);

    expect(b.rows.has("n2")).toBe(true);
  });

  it("reads the logs when it can't decrypt the newest snapshot", async () => {
    const w = world();

    const a = w.device(A);

    w.tick(2 * 86_400_000);

    a.keys.held = "k";

    a.rows.set("keyring", { type: "keyring", fields: { keyring: "k" } });

    a.rows.set("n1", note("one"));

    await a.engine.sync();

    const path = `snapshots/${A}.json`;

    w.cloud.files.set(path, (w.cloud.files.get(path) ?? "").replace("enc:n1", "enc:other-key"));

    const b = w.device(B);

    b.keys.held = "k";

    b.rows.set("keyring", { type: "keyring", fields: { keyring: "k" } });

    await b.engine.sync();

    expect(b.rows.has("n1")).toBe(true);
  });

  /** Notes every upload and listing, in order. */
  const recorded = (cloud: ReturnType<typeof world>["cloud"]) => {
    const calls: string[] = [];

    const { list, create } = cloud;

    cloud.list = async () => {
      calls.push("list");

      return list();
    };

    cloud.create = async (path, body) => {
      calls.push("create");

      return create(path, body);
    };

    return calls;
  };

  it("uploads an edit before listing, once a round went through", async () => {
    const w = world();

    const a = w.device(A);

    const calls = recorded(w.cloud);

    a.rows.set("n1", note("one"));

    await a.engine.sync();

    // The first round of a run lists first.
    expect(calls).toEqual(["list", "create"]);

    calls.length = 0;

    a.rows.set("n1", note("two"));

    await a.engine.sync();

    expect(calls).toEqual(["create", "list"]);
  });

  it("lists first again after a failed round", async () => {
    const w = world();

    const a = w.device(A);

    await a.engine.sync();

    const { list } = w.cloud;

    w.cloud.list = () => Promise.reject(new Error("offline"));

    await expect(a.engine.sync()).rejects.toThrow("offline");

    w.cloud.list = list;

    const calls = recorded(w.cloud);

    a.rows.set("n1", note("one"));

    await a.engine.sync();

    expect(calls).toEqual(["list", "create"]);
  });

  it("uploads nothing early when the key is missing", async () => {
    const w = world();

    const a = w.device(A);

    await a.engine.sync();

    const calls = recorded(w.cloud);

    a.rows.set("keyring", { type: "keyring", fields: { keyring: "K1" } });

    a.rows.set("n1", note("secret"));

    await expect(a.engine.sync()).rejects.toThrow(Locked);

    expect(calls).not.toContain("create");
  });

  it("uploads everything again when the folder was deleted just before an early upload", async () => {
    const w = world();

    const a = w.device(A);

    w.tick(2 * 24 * 3_600_000);

    a.rows.set("n1", note("one"));

    await a.engine.sync();

    w.cloud.files.clear();

    a.rows.set("n2", note("two"));

    await a.engine.sync();

    const c = w.device(C);

    await c.engine.sync();

    expect(visible(c.rows)).toEqual(visible(a.rows));

    expect(c.rows.size).toBe(2);
  });

  it("sends an edit made while the upload before it was on its way", async () => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    await a.engine.sync();

    await b.engine.sync();

    const { create } = w.cloud;

    w.cloud.create = async (path, body) => {
      w.cloud.create = create;

      a.rows.set("n1", note("typed further"));

      w.tick(1);

      return create(path, body);
    };

    a.rows.set("n1", note("typed"));

    await a.engine.sync();

    await a.engine.sync();

    await b.engine.sync();

    expect(b.rows.get("n1")?.fields.content).toBe("typed further");
  });

  /** A writes `count` batches, one edit of the same note each, that B hasn't read yet. */
  const behind = async (count: number) => {
    const w = world();

    const a = w.device(A);

    const b = w.device(B);

    await a.engine.sync();

    await b.engine.sync();

    for (let i = 1; i <= count; i++) {
      w.tick(10);

      a.rows.set("n1", note(`edit ${i}`));

      await a.engine.sync();
    }

    return { w, a, b };
  };

  it("reads up to 6 batches at once and applies them in order", async () => {
    const { w, b } = await behind(8);

    const { read } = w.cloud;

    let open = 0;

    let most = 0;

    let slow = 20;

    w.cloud.read = async (id) => {
      most = Math.max(most, ++open);

      // Each answers sooner than the one asked for before it.
      await new Promise((resolve) => setTimeout(resolve, (slow -= 2)));

      open--;

      return read(id);
    };

    await b.engine.sync();

    expect(most).toBe(6);

    expect(b.rows.get("n1")?.fields.content).toBe("edit 8");

    expect(b.conflicts).toEqual([]);

    expect((await b.store.state()).read[A]).toBe(8);
  });

  it("stops at a batch that vanished since the listing", async () => {
    const { w, b } = await behind(5);

    const { read } = w.cloud;

    w.cloud.read = async (id) => (id === logPath(A, 3) ? null : read(id));

    await b.engine.sync();

    expect(b.rows.get("n1")?.fields.content).toBe("edit 2");

    expect((await b.store.state()).read[A]).toBe(2);
  });

  it("writes its status hourly, not after every pull", async () => {
    const { w, b } = await behind(1);

    const status = () => w.cloud.files.get(`devices/${B}.json`);

    const before = status();

    await b.engine.sync();

    expect(b.rows.has("n1")).toBe(true);

    expect(status()).toBe(before);

    w.tick(3_600_001);

    await b.engine.sync();

    expect(status()).not.toBe(before);

    expect(status()).toContain(`"${A}":1`);
  });

  it("gets ready for the next upload at the end of a round, and doesn't need that to work", async () => {
    const w = world();

    const a = w.device(A);

    const calls = recorded(w.cloud);

    w.cloud.prepare = () => {
      calls.push("prepare");

      return Promise.reject(new Error("offline"));
    };

    a.rows.set("n1", note("one"));

    await a.engine.sync();

    expect(calls).toEqual(["list", "create", "prepare"]);
  });
});
