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
import { toEnvelope, type Envelope } from "./files";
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

        const { deleted, contentBase, ...fields } = c.doc.fields;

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
  const cloud = memoryTransport();

  let time = 1_000_000;

  const device = (id: string) => {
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
            throw new Error("cannot_decrypt");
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
      deviceName: id,
      platform: "test",
      now: () => time,
    });

    return { ...local, engine, keys };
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

    expect([...w.cloud.files.keys()].filter((p) => p.startsWith(`log/${A}/`))).toEqual([]);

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
});
