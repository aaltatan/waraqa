import type { EditorState, Transaction } from "@tiptap/pm/state";
import { TextSelection } from "@tiptap/pm/state";
import { Extension } from "@tiptap/react";
import { findMatches } from "./find";
import { extraRanges, setExtraRanges } from "./multiCursor";
import { fillCells } from "./tableFill";

type Command = (state: EditorState, dispatch?: (tr: Transaction) => void) => boolean;

/**
 * Depth of the "line" around the cursor, as VS Code's line commands see it: the list item it's in
 * (with any nested list), else its paragraph. Null in tables, where moving rows around would break them.
 */
function lineDepth(state: EditorState): number | null {
  const { $from } = state.selection;

  for (let d = $from.depth; d > 0; d--) {
    const name = $from.node(d).type.name;

    if (name === "tableCell" || name === "tableHeader") {
      return null;
    }

    if (name === "listItem" || name === "taskItem") {
      return d;
    }
  }

  return $from.depth > 0 ? $from.depth : null;
}

/** Alt+↑ / Alt+↓: swap the line with the one above or below. */
export const moveLine =
  (dir: 1 | -1): Command =>
  (state, dispatch) => {
    const d = lineDepth(state);

    if (d === null) {
      return false;
    }

    const { $from } = state.selection;

    const parent = $from.node(d - 1);

    const other = $from.index(d - 1) + dir;

    // Already first or last: nothing to do, but don't let the cursor move either.
    if (other < 0 || other >= parent.childCount) {
      return true;
    }

    const sibling = parent.child(other);

    const start = $from.before(d);

    const end = $from.after(d);

    if (dispatch) {
      const tr = state.tr;

      // The selection is inside the line, so mapping through these steps keeps it there.
      if (dir === 1) {
        tr.delete(end, end + sibling.nodeSize).insert(start, sibling);
      } else {
        tr.delete(start - sibling.nodeSize, start).insert(end - sibling.nodeSize, sibling);
      }

      dispatch(tr.scrollIntoView());
    }

    return true;
  };

/** Shift+Alt+↑ / Shift+Alt+↓: duplicate the line; the cursor goes to the copy in that direction. */
export const copyLine =
  (dir: 1 | -1): Command =>
  (state, dispatch) => {
    const d = lineDepth(state);

    if (d === null) {
      return false;
    }

    const { $from, from, to } = state.selection;

    const line = $from.node(d);

    const end = $from.after(d);

    if (dispatch) {
      const tr = state.tr.insert(end, line);

      const shift = dir === 1 ? line.nodeSize : 0;

      tr.setSelection(TextSelection.create(tr.doc, from + shift, Math.min(to, end) + shift));

      dispatch(tr.scrollIntoView());
    }

    return true;
  };

/** Ctrl+Shift+K: delete the line. */
export const deleteLine: Command = (state, dispatch) => {
  const d = lineDepth(state);

  if (d === null) {
    return false;
  }

  const { $from } = state.selection;

  if (dispatch) {
    // The note's only line is emptied rather than removed (a note always has one).
    dispatch(
      d === 1 && state.doc.childCount === 1
        ? state.tr.delete($from.start(d), $from.end(d))
        : state.tr.deleteRange($from.before(d), $from.after(d)),
    );
  }

  return true;
};

/** Ctrl+L: select the paragraph the cursor is in. */
export const selectLine: Command = (state, dispatch) => {
  const { $from } = state.selection;

  if (!$from.parent.isTextblock) {
    return false;
  }

  dispatch?.(state.tr.setSelection(TextSelection.create(state.doc, $from.start(), $from.end())));

  return true;
};

const WORD = /[\p{L}\p{N}\p{M}_]/u;

/**
 * Ctrl+D: select the word at the cursor; with a selection, also select its next occurrence (wrapping
 * around), like VS Code. Typing then replaces every selected occurrence at once (multiCursor.ts).
 */
export const selectNextOccurrence: Command = (state, dispatch) => {
  const { $from, from, to, empty } = state.selection;

  if (empty) {
    const text = $from.parent.textBetween(0, $from.parent.content.size, undefined, "￼");

    let s = $from.parentOffset;

    let e = s;

    while (s > 0 && WORD.test(text[s - 1] ?? "")) {
      s--;
    }

    while (e < text.length && WORD.test(text[e] ?? "")) {
      e++;
    }

    if (s < e) {
      const tr = state.tr.setSelection(TextSelection.create(state.doc, $from.start() + s, $from.start() + e));

      dispatch?.(setExtraRanges(tr, []));
    }

    return true;
  }

  const selected = [...extraRanges(state), { from, to }];

  const free = findMatches(state.doc, state.doc.textBetween(from, to)).filter(
    (m) => !selected.some((r) => r.from === m.from),
  );

  // The next one after the newest selection, else the first (wrap around); none left: nothing to do.
  const next = free.find((m) => m.from >= to) ?? free[0];

  if (next) {
    const tr = state.tr.setSelection(TextSelection.create(state.doc, next.from, next.to));

    dispatch?.(setExtraRanges(tr, selected).scrollIntoView());
  }

  return true;
};

/** VS Code's editing keys. High priority, so Ctrl+Enter beats the hard-break shortcut. */
export const VscodeKeys = Extension.create({
  name: "vscodeKeys",
  priority: 1000,
  addKeyboardShortcuts() {
    const run = (command: Command) => () => command(this.editor.state, this.editor.view.dispatch);

    return {
      "Alt-ArrowUp": run(moveLine(-1)),
      "Alt-ArrowDown": run(moveLine(1)),
      "Shift-Alt-ArrowUp": run(copyLine(-1)),
      "Shift-Alt-ArrowDown": run(copyLine(1)),
      "Mod-Shift-k": run(deleteLine),
      "Mod-l": run(selectLine),
      // In a table, Ctrl+D and Ctrl+R fill cells, as in Excel.
      "Mod-d": run((state, dispatch) => fillCells("down")(state, dispatch) || selectNextOccurrence(state, dispatch)),
      "Mod-r": run(fillCells("right")),
      // New line below / above, without splitting the current one.
      "Mod-Enter": () =>
        this.editor.chain().setTextSelection(this.editor.state.selection.$from.end()).keyboardShortcut("Enter").run(),
      "Mod-Shift-Enter": () => {
        const start = this.editor.state.selection.$from.start();

        return this.editor.chain().setTextSelection(start).keyboardShortcut("Enter").setTextSelection(start).run();
      },
      "Mod-]": () => this.editor.commands.keyboardShortcut("Tab"),
      "Mod-[": () => this.editor.commands.keyboardShortcut("Shift-Tab"),
    };
  },
});
