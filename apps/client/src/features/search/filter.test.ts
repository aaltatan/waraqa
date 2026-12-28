import { describe, expect, it } from "vitest";
import type { Note } from "../notes/notes";
import { filterNotes, ftsQuery, isFiltered, NO_FILTERS, orderAt, sortNotes } from "./filter";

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
  fill_in: 0,
  paper: null,
  sort_order: null,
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

describe("manual sort", () => {
  const notes = [4, 3, 2, 1].map((at) => note(`n${at}`, { created_at: at * 1000 }));

  /** The order after moving one note onto another's place. */
  const move = (list: Note[], from: string, to: string) => {
    const find = (id: string) => list.find((n) => n.id === id) as Note;

    const sort_order = orderAt(list, find(from), find(to));

    return sortNotes(
      list.map((n) => (n.id === from && sort_order !== null ? { ...n, sort_order } : n)),
      "manual",
    );
  };

  const ids = (list: Note[]) => list.map((n) => n.id).join();

  it("starts newest first", () => {
    expect(ids(sortNotes([...notes].reverse(), "manual"))).toBe("n4,n3,n2,n1");
  });

  it("puts a note in another's place, up, down and at both ends", () => {
    expect(ids(move(notes, "n1", "n3"))).toBe("n4,n1,n3,n2");

    expect(ids(move(notes, "n4", "n2"))).toBe("n3,n2,n4,n1");

    expect(ids(move(notes, "n2", "n4"))).toBe("n2,n4,n3,n1");

    expect(ids(move(notes, "n4", "n1"))).toBe("n3,n2,n1,n4");

    expect(ids(move(move(notes, "n4", "n1"), "n2", "n3"))).toBe("n2,n3,n1,n4");
  });

  it("keeps pinned notes above the others", () => {
    const pinned = note("p", { pinned: 1, created_at: 500 });

    expect(ids(move([pinned, ...notes], "n1", "n4"))).toBe("p,n1,n4,n3,n2");

    expect(orderAt([pinned, ...notes], notes[0], pinned)).toBeNull();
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
