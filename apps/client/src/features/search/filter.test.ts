import { describe, expect, it } from "vitest";
import type { Note } from "../notes/notes";
import { filterNotes, ftsQuery, isFiltered, NO_FILTERS, sortNotes } from "./filter";

describe("isFiltered", () => {
  it("treats a search typed and then cleared as no filter", () => {
    expect(isFiltered({ ...NO_FILTERS, query: "  " })).toBe(false);

    expect(isFiltered({ ...NO_FILTERS, query: "milk" })).toBe(true);

    expect(isFiltered({ ...NO_FILTERS, color: "blue" })).toBe(true);
  });
});

const note = (id: string, extra: Partial<Note> = {}): Note => ({
  id,
  title: id,
  content: "{}",
  content_text: id,
  color: "yellow",
  text_color: null,
  font_family: "Segoe UI",
  font_size: 14,
  group_id: null,
  pinned: 0,
  locked: 0,
  paper: null,
  archived_at: null,
  trashed_at: null,
  created_at: 1,
  updated_at: 1,
  has_conflict: 0,
  local_only: 0,
  ...extra,
});

describe("ftsQuery", () => {
  it("quotes every word and makes it a prefix", () => {
    expect(ftsQuery("  shop  مست ")).toBe('"shop"* "مست"*');
  });

  it("strips quotes and returns null for nothing", () => {
    expect(ftsQuery('a"b')).toBe('"ab"*');

    expect(ftsQuery('  " ')).toBeNull();
  });
});

describe("sortNotes", () => {
  it("puts pinned notes first, then the chosen order", () => {
    const notes = [note("b", { updated_at: 3 }), note("a", { pinned: 1, updated_at: 1 }), note("c", { updated_at: 2 })];

    expect(sortNotes(notes, "updated").map((n) => n.id)).toEqual(["a", "b", "c"]);

    expect(sortNotes(notes, "title").map((n) => n.id)).toEqual(["a", "b", "c"]);

    expect(sortNotes([note("x", { created_at: 1 }), note("y", { created_at: 2 })], "created")[0]?.id).toBe("y");
  });
});

describe("filterNotes", () => {
  it("combines text matches, tag, color and reminder", () => {
    const notes = [note("a", { color: "blue" }), note("b"), note("c")];

    const context = { matches: new Set(["a", "b"]), noteTags: new Map([["b", ["t1"]]]), withReminder: new Set(["b"]) };

    expect(filterNotes(notes, NO_FILTERS, context).map((n) => n.id)).toEqual(["a", "b"]);

    expect(filterNotes(notes, { ...NO_FILTERS, tagId: "t1", hasReminder: true }, context).map((n) => n.id)).toEqual([
      "b",
    ]);

    expect(
      filterNotes(notes, { ...NO_FILTERS, color: "blue" }, { ...context, matches: null }).map((n) => n.id),
    ).toEqual(["a"]);
  });
});
