import { normalizeArabic } from "../../db/normalize";

/**
 * The command palette's seven ways to match notes, ported from salariez
 * (salariez/domain/shared/search.py, D141/D142). Runs in memory over the notes' title and the
 * lines of their plain text; the Notes Manager's search box keeps using the FTS5 index.
 */
export const SEARCH_METHODS = ["keywords", "straight", "whole_words", "fuzzy", "starts_with", "exact", "vector"] as const;

export type SearchMethod = (typeof SEARCH_METHODS)[number];

/** A word this similar to a term holds it (difflib ratio). */
const FUZZY_RATIO = 0.75;

/** Shorter terms only hold as substrings. */
const FUZZY_SHORTEST = 3;

/** A note scoring less is not a vector match. */
export const VECTOR_MIN = 0.3;

const SPLIT: ReadonlySet<SearchMethod> = new Set(["keywords", "whole_words", "fuzzy", "vector"]);

/** Persian lookalikes and invisible marks, which salariez folds (arapy) and normalizeArabic doesn't. */
const EXTRA: Record<string, string> = { ک: "ك", ی: "ي", ہ: "ه" };

/** Harakat and tatweel dropped, letter shapes and digits unified, lower case, one space. */
export function fold(text: string): string {
  return normalizeArabic(text)
    .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "")
    .replace(/[کیہ]/g, (c) => EXTRA[c] ?? c)
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export type Terms = { include: string[]; exclude: string[] };

/** The terms of `text`; word methods split it and take `!word` as excluded. */
export function parse(text: string, method: SearchMethod): Terms {
  const folded = fold(text);

  if (!SPLIT.has(method)) {
    return { include: folded ? [folded] : [], exclude: [] };
  }

  const words = folded.split(" ").filter(Boolean);

  return {
    include: words.filter((w) => !w.startsWith("!")),
    exclude: words.filter((w) => w.startsWith("!") && w.length > 1).map((w) => w.slice(1)),
  };
}

/** Python's `difflib.SequenceMatcher(None, a, b, autojunk=False).ratio()`: 2·matches / total length. */
export function ratio(a: string, b: string): number {
  const x = [...a];

  const y = [...b];

  if (x.length + y.length === 0) {
    return 1;
  }

  const positions = new Map<string, number[]>();

  y.forEach((c, j) => positions.set(c, [...(positions.get(c) ?? []), j]));

  // Longest common block, earliest in a then in b (difflib's find_longest_match without junk).
  const longest = (alo: number, ahi: number, blo: number, bhi: number) => {
    let best = { i: alo, j: blo, k: 0 };

    let runs = new Map<number, number>();

    for (let i = alo; i < ahi; i++) {
      const next = new Map<number, number>();

      for (const j of positions.get(x[i]) ?? []) {
        if (j < blo) {
          continue;
        }

        if (j >= bhi) {
          break;
        }

        const k = (runs.get(j - 1) ?? 0) + 1;

        next.set(j, k);

        if (k > best.k) {
          best = { i: i - k + 1, j: j - k + 1, k };
        }
      }

      runs = next;
    }

    return best;
  };

  let matched = 0;

  const queue = [[0, x.length, 0, y.length]];

  while (queue.length > 0) {
    const [alo, ahi, blo, bhi] = queue.pop() ?? [0, 0, 0, 0];

    const { i, j, k } = longest(alo, ahi, blo, bhi);

    if (k === 0) {
      continue;
    }

    matched += k;

    if (alo < i && blo < j) {
      queue.push([alo, i, blo, j]);
    }

    if (i + k < ahi && j + k < bhi) {
      queue.push([i + k, ahi, j + k, bhi]);
    }
  }

  return (2 * matched) / (x.length + y.length);
}

function fuzzyHolds(term: string, texts: string[]): boolean {
  if (texts.some((t) => t.includes(term))) {
    return true;
  }

  const n = [...term].length;

  // ratio can't reach FUZZY_RATIO when the lengths are this far apart (difflib's real_quick_ratio).
  const close = (word: string) => (2 * Math.min(n, [...word].length)) / (n + [...word].length) >= FUZZY_RATIO;

  return (
    n >= FUZZY_SHORTEST &&
    texts.some((t) => t.split(" ").some((word) => word && close(word) && ratio(term, word) >= FUZZY_RATIO))
  );
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A word character as Python's `\w` sees it, in Arabic too. */
const W = "[\\p{L}\\p{M}\\p{N}_]";

/** Whether one term holds in a note's folded lines, the way `method` matches. */
function holds(method: SearchMethod, term: string, texts: string[]): boolean {
  switch (method) {
    case "whole_words": {
      const re = new RegExp(`(?<!${W})${escape(term)}(?!${W})`, "u");

      return texts.some((t) => re.test(t));
    }

    case "starts_with":
      return texts.some((t) => t.startsWith(term));

    case "exact":
      return texts.some((t) => t === term);

    case "fuzzy":
      return fuzzyHolds(term, texts);

    default:
      return texts.some((t) => t.includes(term));
  }
}

/** The letter trigrams of `text` (folded), each word padded with spaces. */
export function trigrams(text: string): Map<string, number> {
  const grams = new Map<string, number>();

  for (const word of text.split(" ").filter(Boolean)) {
    const padded = [..." ", ...word, " "];

    for (let i = 0; i + 3 <= padded.length; i++) {
      const gram = padded.slice(i, i + 3).join("");

      grams.set(gram, (grams.get(gram) ?? 0) + 1);
    }
  }

  return grams;
}

/** The cosine of two gram vectors: 1 for the same grams, 0 for none shared or an empty one. */
export function cosine(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0;

  for (const [gram, count] of a) {
    dot += count * (b.get(gram) ?? 0);
  }

  const norm = (v: Map<string, number>) => Math.sqrt([...v.values()].reduce((s, c) => s + c * c, 0));

  const norms = norm(a) * norm(b);

  return norms ? dot / norms : 0;
}

/** How close the included terms are to the note's best line; 0 with an excluded term. */
export function vectorScore(terms: Terms, texts: string[]): number {
  if (terms.exclude.some((term) => texts.some((t) => t.includes(term)))) {
    return 0;
  }

  const query = trigrams(terms.include.join(" "));

  return Math.max(0, ...texts.map((t) => cosine(query, trigrams(t))));
}

/** Whether a note's folded lines match: every included term holds, no excluded one does. */
export function matches(method: SearchMethod, terms: Terms, texts: string[]): boolean {
  return (
    terms.include.every((t) => holds(method, t, texts)) && !terms.exclude.some((t) => holds(method, t, texts))
  );
}

export type Searchable = { id: string; title: string; content_text: string };

/** A note's title and each line of its text, folded: what the methods look at. */
export const linesOf = (note: Searchable) => [note.title, ...note.content_text.split("\n")].map(fold).filter(Boolean);

/**
 * The ids of the notes that match, in the given order (newest first, say); "vector" orders them
 * closest first. An empty query matches every note.
 */
export function searchWith(method: SearchMethod, text: string, notes: Searchable[]): string[] {
  const terms = parse(text, method);

  if (terms.include.length === 0 && terms.exclude.length === 0) {
    return notes.map((n) => n.id);
  }

  if (method === "vector") {
    return notes
      .map((n) => ({ id: n.id, score: vectorScore(terms, linesOf(n)) }))
      .filter((s) => s.score >= VECTOR_MIN)
      .sort((a, b) => b.score - a.score)
      .map((s) => s.id);
  }

  return notes.filter((n) => matches(method, terms, linesOf(n))).map((n) => n.id);
}
