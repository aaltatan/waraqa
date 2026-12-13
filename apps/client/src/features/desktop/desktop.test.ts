import { invoke } from "@tauri-apps/api/core";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

vi.mock("@tauri-apps/api/event", () => ({ emit: vi.fn(), listen: vi.fn() }));

vi.mock("@tauri-apps/plugin-clipboard-manager", () => ({ readText: vi.fn() }));

vi.mock("../../db", () => ({ execute: vi.fn(), select: vi.fn(), update: vi.fn(), sqlBool: {} }));

vi.mock("./noteWindows", () => ({ WindowRow: {}, getWindow: vi.fn(), setWindow: vi.fn() }));

vi.mock("../notes/notes", () => ({}));

vi.mock("../notes/templates", () => ({}));

vi.mock("../notes/undo", () => ({}));

vi.mock("../settings/settings", () => ({ useSettings: { getState: () => ({ device: { visibleGroup: "g1" } }) } }));

const { openCreated, toggleAll } = await import("./desktop");

const db = await import("../../db");

const row = (id: string) => ({ note_id: id, x: null, y: null, width: null, height: null });

const opened = () =>
  vi
    .mocked(invoke)
    .mock.calls.filter(([command]) => command === "open_note")
    .map(([, args]) => args);

beforeEach(() => {
  vi.mocked(invoke).mockReset();

  vi.mocked(db.execute).mockReset();

  vi.mocked(db.select).mockReset().mockResolvedValue([]);
});

describe("notes another device created", () => {
  it("open once they're in the shown group, even if they arrived outside it, and only once", async () => {
    await openCreated(["n1"]);

    expect(opened()).toEqual([]);

    // Marked visible anyway, so showing its group later opens it too.
    expect(vi.mocked(db.execute).mock.calls[0][1]).toContain("n1");

    // The other device then moved it into the shown group: an edit, not a new note.
    vi.mocked(db.select).mockResolvedValueOnce([row("n1")]);

    await openCreated([]);

    expect(opened()).toEqual([{ id: "n1", geometry: null, focus: false }]);

    vi.mocked(db.select).mockClear();

    await openCreated([]);

    expect(db.select).not.toHaveBeenCalled();
  });
});

describe("the show/hide-all hotkey", () => {
  it("puts every note of the shown group on the desktop, hidden ones too", async () => {
    vi.mocked(invoke).mockResolvedValueOnce(false);

    vi.mocked(db.select).mockResolvedValue([row("n1"), row("n2")]);

    await toggleAll();

    expect(vi.mocked(db.execute).mock.calls.some(([sql]) => sql.includes("SET visible = 1"))).toBe(true);

    expect(opened()).toHaveLength(2);
  });

  it("hides the notes when one has focus", async () => {
    vi.mocked(invoke).mockResolvedValueOnce(true);

    await toggleAll();

    expect(invoke).toHaveBeenLastCalledWith("hide_notes");

    expect(db.execute).not.toHaveBeenCalled();
  });
});
