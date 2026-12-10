import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Note } from "./notes";

const updateNote = vi.fn<(id: string, patch: object) => Promise<void>>(() => Promise.resolve());

vi.mock("./notes", () => ({ updateNote }));

const { changeEach, changeNote, changeNotes, recordNew, redo, undo, useUndo } = await import("./undo");

const note = { id: "n1", color: "yellow", pinned: 0, trashed_at: null } as Note;

describe("note undo", () => {
  beforeEach(async () => {
    vi.useFakeTimers();

    // Empty both stacks left by earlier tests.
    for (let i = 0; i < 60; i++) {
      await undo();
    }

    updateNote.mockClear();
  });

  it("undo restores the old values and redo re-applies the change", async () => {
    await changeNote(note, { color: "blue" });

    await undo();

    expect(updateNote).toHaveBeenLastCalledWith("n1", { color: "yellow" });

    await redo();

    expect(updateNote).toHaveBeenLastCalledWith("n1", { color: "blue" });
  });

  it("a new change clears redo", async () => {
    await changeNote(note, { color: "blue" });

    await undo();

    await changeNote(note, { pinned: 1 });

    updateNote.mockClear();

    await redo();

    expect(updateNote).not.toHaveBeenCalled();
  });

  it("quick changes to the same field are one step", async () => {
    await changeNote(note, { color: "blue" });

    vi.advanceTimersByTime(200);

    await changeNote({ ...note, color: "blue" }, { color: "green" });

    await undo();

    expect(updateNote).toHaveBeenLastCalledWith("n1", { color: "yellow" });

    updateNote.mockClear();

    await undo();

    expect(updateNote).not.toHaveBeenCalled();
  });

  it("undoing a new note trashes it, and a label shows the toast", async () => {
    recordNew("n2");

    await undo();

    expect(updateNote).toHaveBeenLastCalledWith("n2", { trashed_at: expect.any(Number) as number });

    await changeNote(note, { trashed_at: 5 }, "undo.trashed");

    expect(useUndo.getState().toast?.label).toBe("undo.trashed");
  });

  it("a bulk change is one step that restores each note's own value", async () => {
    await changeNotes([note, { ...note, id: "n3", pinned: 1 }], { pinned: 1 });

    updateNote.mockClear();

    await undo();

    expect(updateNote).toHaveBeenCalledWith("n1", { pinned: 0 });

    expect(updateNote).toHaveBeenCalledWith("n3", { pinned: 1 });

    expect(updateNote).toHaveBeenCalledTimes(2);

    await redo();

    expect(updateNote).toHaveBeenLastCalledWith("n3", { pinned: 1 });

    expect(updateNote).toHaveBeenCalledTimes(4);
  });

  it("a different change per note (a merge) is undone and redone in one step", async () => {
    const other = { ...note, id: "n2" };

    await changeEach([
      { note, patch: { color: "blue" } },
      { note: other, patch: { trashed_at: 5 } },
    ]);

    updateNote.mockClear();

    await undo();

    expect(updateNote.mock.calls).toEqual([
      ["n1", { color: "yellow" }],
      ["n2", { trashed_at: null }],
    ]);

    updateNote.mockClear();

    await redo();

    expect(updateNote.mock.calls).toEqual([
      ["n1", { color: "blue" }],
      ["n2", { trashed_at: 5 }],
    ]);
  });
});
