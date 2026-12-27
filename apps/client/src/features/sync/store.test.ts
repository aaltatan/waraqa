import { describe, expect, it, vi } from "vitest";

// store.ts opens the database on import; this test only reads its column map.
vi.mock("../../db", () => ({ execute: vi.fn(), select: vi.fn() }));

vi.mock("../../lib/events", () => ({ notifyChange: vi.fn() }));

vi.mock("../history/history", () => ({ keepVersion: vi.fn() }));

const { COLUMNS, sqliteStore } = await import("./store");

const db = await import("../../db");

const { notifyChange } = await import("../../lib/events");

const note = (content: string) => ({
  title: content,
  content,
  contentText: content,
  contentBase: null,
  color: "yellow",
  textColor: null,
  fontFamily: "Segoe UI",
  fontSize: 14,
  groupId: null,
  pinned: false,
  archivedAt: null,
  trashedAt: null,
  createdAt: 1,
  updatedAt: 1,
  deleted: false,
});

/** Applies `incoming` to a note whose table row holds `typed` and whose entity copy holds `recorded`. */
async function applyOver(typed: string, recorded: string, incoming: ReturnType<typeof note>) {
  vi.mocked(db.execute).mockClear();

  vi.mocked(db.select)
    .mockResolvedValueOnce([{ title: typed, content: typed, content_text: typed }])
    .mockResolvedValueOnce([{ id: "n1", type: "note", doc: JSON.stringify({ fields: note(recorded), clocks: {} }) }]);

  await sqliteStore.applyRemote([
    { id: "n1", type: "note", doc: { fields: incoming, clocks: { content: "c2" } }, conflict: null },
  ]);

  const sql = vi.mocked(db.execute).mock.calls.map(([query, values]) => ({ query, values: values ?? [] }));

  return {
    written: sql.find((c) => c.query.startsWith("INSERT INTO notes"))?.values,
    keptAside: sql.find((c) => c.query.includes("INSERT INTO local_revisions"))?.values,
  };
}

describe("applying a remote version over a body saved meanwhile", () => {
  it("keeps the saved body when the remote version didn't change it", async () => {
    const { written, keptAside } = await applyOver("typed", "base", { ...note("base"), color: "pink" });

    expect(written).toContain("typed");

    expect(written).toContain("pink");

    expect(keptAside).toBeUndefined();
  });

  it("keeps the saved body aside when the remote version brings a new one", async () => {
    const { written, keptAside } = await applyOver("typed", "base", note("from B"));

    expect(written).toContain("from B");

    expect(keptAside).toContain("typed");
  });

  it("changes nothing when nothing was saved meanwhile", async () => {
    const { written, keptAside } = await applyOver("base", "base", note("from B"));

    expect(written).toContain("from B");

    expect(keptAside).toBeUndefined();
  });
});

describe("reading the tables for sync", () => {
  it("leaves `locked`, `fillIn`, `paper` and `sortOrder` out while they hold their default, so notes recorded before it existed stay unchanged", async () => {
    const row = { id: "", title: "", content: "", content_text: "", pinned: 0, locked: 0, fill_in: 0, paper: null, sort_order: null };

    vi.mocked(db.select).mockImplementation(
      (_schema, query) =>
        Promise.resolve(
          query.startsWith("SELECT * FROM notes")
            ? [
                { ...row, id: "open" },
                { ...row, id: "shut", locked: 1, fill_in: 1, paper: "dots", sort_order: -2.5 },
              ]
            : [],
        ) as never,
    );

    const rows = await sqliteStore.rows();

    expect(rows.get("open")?.fields).not.toHaveProperty("locked");

    expect(rows.get("open")?.fields).not.toHaveProperty("fillIn");

    expect(rows.get("open")?.fields).not.toHaveProperty("paper");

    expect(rows.get("open")?.fields).not.toHaveProperty("sortOrder");

    expect(rows.get("shut")?.fields.paper).toBe("dots");

    expect(rows.get("shut")?.fields.sortOrder).toBe(-2.5);

    expect(rows.get("shut")?.fields.locked).toBe(true);

    expect(rows.get("shut")?.fields.fillIn).toBe(true);

    vi.mocked(db.select).mockReset();
  });
});

describe("a catch-up with many changes", () => {
  it("still names the notes another device created", async () => {
    vi.mocked(db.select).mockReset().mockResolvedValue([]);

    vi.mocked(notifyChange).mockClear();

    await sqliteStore.applyRemote(
      Array.from({ length: 60 }, (_, i) => ({
        id: `n${i}`,
        type: "note" as const,
        doc: { fields: note("text"), clocks: { content: "c1" } },
        conflict: null,
        isNew: i === 59,
      })),
    );

    expect(notifyChange).toHaveBeenCalledWith({ type: "note", source: "sync", created: ["n59"] });

    vi.mocked(db.select).mockReset();
  });
});

/** note_windows columns and other per-device state (CLAUDE.md §5.2), in both spellings. */
const DEVICE_LOCAL = [
  "x",
  "y",
  "width",
  "height",
  "monitor_name",
  "monitorName",
  "visible",
  "rolled_up",
  "rolledUp",
  "opacity",
  "always_on_top",
  "alwaysOnTop",
  "z_order",
  "zOrder",
  "has_conflict",
  "hasConflict",
  "local_only",
  "localOnly",
];

describe("synced columns", () => {
  it("never include device-local window state", () => {
    for (const { map } of Object.values(COLUMNS)) {
      for (const [field, column] of Object.entries(map)) {
        expect(DEVICE_LOCAL).not.toContain(field);

        expect(DEVICE_LOCAL).not.toContain(column);
      }
    }
  });

  it("never read the note_windows table", () => {
    expect(Object.values(COLUMNS).map((c) => c.table)).not.toContain("note_windows");
  });
});
