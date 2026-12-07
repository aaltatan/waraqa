import { describe, expect, it, vi } from "vitest";
import type { Note } from "./notes";
import { patchNotes } from "./useNotes";

vi.mock("../../db", () => ({}));

const note = (id: string, updated_at: number) => ({ id, updated_at }) as Note;

describe("patchNotes", () => {
  const list = [note("b", 2), note("a", 1)];

  it("replaces a note and keeps newest first", () => {
    expect(patchNotes(list, "a", note("a", 3)).map((n) => n.id)).toEqual(["a", "b"]);
  });

  it("adds a new note", () => {
    expect(patchNotes(list, "c", note("c", 0)).map((n) => n.id)).toEqual(["b", "a", "c"]);
  });

  it("removes a deleted note", () => {
    expect(patchNotes(list, "b", null).map((n) => n.id)).toEqual(["a"]);
  });
});
