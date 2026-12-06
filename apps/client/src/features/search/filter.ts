import type { Note } from "../notes/notes";

export const SORTS = ["updated", "created", "title", "color"] as const;

export type SortBy = (typeof SORTS)[number];

export type Filters = {
  query: string;
  /** null = any tag. */
  tagId: string | null;
  /** Palette name; null = any color. */
  color: string | null;
  hasReminder: boolean;
};

export const NO_FILTERS: Filters = { query: "", tagId: null, color: null, hasReminder: false };

/** True when any filter narrows the list (a cleared search box counts as no filter). */
export function isFiltered(f: Filters): boolean {
  return f.query.trim() !== "" || f.tagId !== null || f.color !== null || f.hasReminder;
}

/** Pinned notes first, then by the chosen order (newest first for dates). */
export function sortNotes(notes: Note[], by: SortBy): Note[] {
  const order = (a: Note, b: Note) => {
    switch (by) {
      case "created":
        return b.created_at - a.created_at;

      case "title":
        return a.title.localeCompare(b.title) || b.updated_at - a.updated_at;

      case "color":
        return a.color.localeCompare(b.color) || b.updated_at - a.updated_at;

      default:
        return b.updated_at - a.updated_at;
    }
  };

  return [...notes].sort((a, b) => b.pinned - a.pinned || order(a, b));
}

/** `matches`: ids found by the text search, or null when there is no query. */
export function filterNotes(
  notes: Note[],
  filters: Filters,
  context: { matches: Set<string> | null; noteTags: Map<string, string[]>; withReminder: Set<string> },
): Note[] {
  return notes.filter(
    (n) =>
      (context.matches === null || context.matches.has(n.id)) &&
      (filters.tagId === null || (context.noteTags.get(n.id) ?? []).includes(filters.tagId)) &&
      (filters.color === null || n.color === filters.color) &&
      (!filters.hasReminder || context.withReminder.has(n.id)),
  );
}

/** FTS5 query for search-as-you-type: every word must match, the last one may be unfinished. */
export function ftsQuery(normalized: string): string | null {
  const words = normalized
    .split(/\s+/)
    .map((w) => w.replace(/"/g, ""))
    .filter(Boolean);

  if (words.length === 0) {
    return null;
  }

  // Quoted, so FTS5 operators (AND, NEAR, -, *) typed by the user stay plain words.
  return words.map((w) => `"${w}"*`).join(" ");
}
