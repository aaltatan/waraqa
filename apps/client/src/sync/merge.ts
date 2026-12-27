import type { Hlc } from "../lib/hlc";

export type EntityType = "note" | "group" | "tag" | "reminder" | "settings" | "keyring";

/** An entity's synced fields (plus `deleted`) and the clock of the last write to each clock key. */
export type Doc = {
  fields: Record<string, unknown>;
  clocks: Record<string, Hlc>;
};

/**
 * A note's title and plain text are derived from its body, and `contentBase(s)` describe the body, so
 * they all share the body's clock: they always come from the same edit.
 */
const CONTENT_GROUP = ["content", "contentText", "title", "contentBase", "contentBases"];

/** Set by recordLocal, never by the caller: they say which earlier bodies this one was edited from. */
const ANCESTRY = new Set(["contentBase", "contentBases"]);

/** How many earlier body clocks a note keeps: enough for a run of edits between two syncs. */
const MAX_BASES = 10;

function clockKey(type: EntityType, field: string): string {
  return type === "note" && CONTENT_GROUP.includes(field) ? "content" : field;
}

function fieldsOf(type: EntityType, key: string, doc: Doc): string[] {
  return Object.keys(doc.fields).filter((f) => clockKey(type, f) === key);
}

export function docHlc(doc: Doc): Hlc {
  return Object.values(doc.clocks).reduce((a, b) => (b > a ? b : a), "");
}

/** The body that lost a concurrent edit; kept as a local revision so nothing typed is lost. */
export type Conflict = { content: unknown; contentText: unknown; clock: Hlc };

/**
 * Field-level last-writer-wins: for every clock key, the side with the higher clock wins. The result
 * doesn't depend on the order changes arrive in, and merging the same change twice changes nothing.
 * For a note body it also reports a concurrent edit (neither side was edited from the other).
 */
export function merge(type: EntityType, local: Doc | null, remote: Doc): { doc: Doc; conflict: Conflict | null } {
  if (!local) {
    return { doc: remote, conflict: null };
  }

  const fields = { ...local.fields };

  const clocks = { ...local.clocks };

  for (const [key, remoteClock] of Object.entries(remote.clocks)) {
    if (remoteClock > (local.clocks[key] ?? "")) {
      for (const f of fieldsOf(type, key, local)) {
        delete fields[f];
      }

      for (const f of fieldsOf(type, key, remote)) {
        fields[f] = remote.fields[f];
      }

      clocks[key] = remoteClock;
    }
  }

  return { doc: { fields, clocks }, conflict: type === "note" ? bodyConflict(local, remote) : null };
}

/** Clocks of the bodies this one was edited from, newest first (`contentBases` is missing from older app versions). */
function ancestors(doc: Doc): unknown[] {
  const bases = doc.fields.contentBases;

  return [doc.fields.contentBase, ...(Array.isArray(bases) ? bases : [])];
}

function bodyConflict(local: Doc, remote: Doc): Conflict | null {
  const l = local.clocks.content;

  const r = remote.clocks.content;

  // One body was edited from the other (directly or a few edits later): a follow-up, not a conflict.
  if (!l || !r || l === r || ancestors(remote).includes(l) || ancestors(local).includes(r)) {
    return null;
  }

  // The same text on both sides: nothing to choose (e.g. two devices joining a new account with the same notes).
  if (local.fields.content === remote.fields.content) {
    return null;
  }

  const loser = l > r ? remote : local;

  return { content: loser.fields.content, contentText: loser.fields.contentText, clock: loser.clocks.content ?? "" };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Turns the current local values into a new version of `prev`: every clock key whose values changed
 * gets a fresh clock. Returns null when nothing changed. `contentBase` and `contentBases` are set here:
 * the clock of the body this edit started from, and the clocks of the last few bodies before it.
 */
export function recordLocal(
  type: EntityType,
  prev: Doc | null,
  current: Record<string, unknown>,
  now: () => Hlc,
): Doc | null {
  const changed = new Set<string>();

  for (const f of new Set([...Object.keys(current), ...Object.keys(prev?.fields ?? {})])) {
    if (!ANCESTRY.has(f) && !same(current[f], prev?.fields[f])) {
      changed.add(clockKey(type, f));
    }
  }

  if (changed.size === 0) {
    return null;
  }

  const fields = { ...current };

  const clocks = { ...prev?.clocks };

  if (type === "note") {
    const prevBases = Array.isArray(prev?.fields.contentBases) ? (prev.fields.contentBases as unknown[]) : [];

    if (changed.has("content")) {
      fields.contentBase = prev?.clocks.content ?? null;

      fields.contentBases = (prev?.clocks.content ? [prev.clocks.content, ...prevBases] : prevBases).slice(
        0,
        MAX_BASES,
      );
    } else {
      fields.contentBase = prev?.fields.contentBase ?? null;

      fields.contentBases = prevBases;
    }
  }

  const stamp = now();

  for (const key of changed) {
    clocks[key] = stamp;
  }

  return { fields, clocks };
}
