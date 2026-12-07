import { useEffect } from "react";
import { create } from "zustand";
import type { Key } from "../../i18n";
import { updateNote, type Note, type NotePatch } from "./notes";

/**
 * Undo / redo for changes to a note itself (look, group, pin, title, trash, archive, new). The body
 * has the editor's own undo. Each window keeps its own stack, in memory only.
 */
type Step = { id: string; before: NotePatch; after: NotePatch; at: number };

const LIMIT = 50;

// Changes to the same fields of a note this close together are one step (dragging a color picker).
const MERGE_MS = 1000;

const undos: Step[] = [];

const redos: Step[] = [];

/** The latest trash or archive, for the "Undo" toast. */
export const useUndo = create<{ toast: { label: Key; at: number } | null }>(() => ({ toast: null }));

const keysOf = (patch: NotePatch) => Object.keys(patch).sort().join();

export function record(id: string, before: NotePatch, after: NotePatch, label: Key | null = null) {
  const now = Date.now();

  const top = undos.at(-1);

  if (top && top.id === id && keysOf(top.after) === keysOf(after) && now - top.at < MERGE_MS) {
    top.after = after;

    top.at = now;
  } else {
    undos.push({ id, before, after, at: now });

    if (undos.length > LIMIT) {
      undos.shift();
    }
  }

  redos.length = 0;

  if (label) {
    useUndo.setState({ toast: { label, at: now } });
  }
}

/** Saves the change and makes it undoable. */
export async function changeNote(note: Note, patch: NotePatch, label: Key | null = null) {
  const before = Object.fromEntries(Object.keys(patch).map((k) => [k, note[k as keyof NotePatch]])) as NotePatch;

  await updateNote(note.id, patch);

  record(note.id, before, patch, label);
}

/** A new (or duplicated) note: undoing it moves it to the trash. */
export function recordNew(id: string) {
  record(id, { trashed_at: Date.now() }, { trashed_at: null });
}

async function move(from: Step[], to: Step[], side: "before" | "after") {
  const step = from.pop();

  if (!step) {
    return;
  }

  try {
    await updateNote(step.id, step[side]);
  } catch (e) {
    from.push(step);

    throw e;
  }

  to.push(step);

  useUndo.setState({ toast: null });
}

export const undo = () => move(undos, redos, "before");

export const redo = () => move(redos, undos, "after");

/** Ctrl+Z / Ctrl+Y (or Ctrl+Shift+Z) outside text fields and the editor, which keep their own undo. */
export function useUndoKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target;

      if (
        !e.ctrlKey ||
        e.altKey ||
        (t instanceof HTMLElement && (t.isContentEditable || t.closest("input, textarea, select")))
      ) {
        return;
      }

      const key = e.key.toLowerCase();

      if (key === "z" && !e.shiftKey) {
        e.preventDefault();

        void undo();
      } else if (key === "y" || (key === "z" && e.shiftKey)) {
        e.preventDefault();

        void redo();
      }
    };

    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
