import { describe, expect, it } from "vitest";
import { createClock } from "../lib/hlc";
import { createEngine, type Applied, type Entry, type Row, type Store, type SyncState } from "./engine";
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

    const engine = createEngine({
      transport: cloud,
      store: local.store,
      clock: createClock(id, () => time),
      deviceId: id,
      deviceName: id,
      platform: "test",
      now: () => time,
    });

    return { ...local, engine };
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
});
