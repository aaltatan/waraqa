import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { Extension } from "@tiptap/react";

/**
 * VS Code-style multiple cursors. ProseMirror has one selection, so the extra cursors and selections
 * live in this plugin's state, are drawn as decorations, and typing, Backspace, Delete and paste are
 * applied at every one of them in a single (undoable) transaction.
 * shortcut: arrow keys, Home/End and clicks drop the extra cursors instead of moving them all; Enter
 * and Tab also drop them first.
 */
export type Range = { from: number; to: number };

const key = new PluginKey<Range[]>("multiCursor");

/** The extra cursors and selections (not the main selection). */
export function extraRanges(state: EditorState): Range[] {
  return key.getState(state) ?? [];
}

/** Marks `tr` as setting the extra ranges (otherwise a plain cursor move clears them). */
export function setExtraRanges(tr: Transaction, ranges: Range[]) {
  return tr.setMeta(key, ranges);
}

/**
 * Replaces the main selection (`main`, default the current one) and every extra range with `text`
 * ("" deletes), leaving a cursor after each edit.
 */
export function editAll(state: EditorState, text: string, main: Range = state.selection): Transaction {
  const seen = new Set<number>();

  // Highest first, so each edit leaves the positions of the ones still to do alone.
  const all = [{ from: main.from, to: main.to }, ...extraRanges(state)]
    .filter((r) => !seen.has(r.from) && seen.add(r.from))
    .sort((a, b) => b.from - a.from);

  const tr = state.tr;

  for (const r of all) {
    if (text) {
      tr.insertText(text, r.from, r.to);
    } else if (r.from < r.to) {
      tr.delete(r.from, r.to);
    }
  }

  const after = (r: Range) => {
    const pos = tr.mapping.map(r.to, 1);

    return { from: pos, to: pos };
  };

  tr.setSelection(TextSelection.create(tr.doc, after(main).from));

  return setExtraRanges(
    tr,
    extraRanges(state)
      .map(after)
      .filter((r) => r.from !== tr.selection.from),
  ).scrollIntoView();
}

/** Backspace (-1) or Delete (1) at every cursor; a selection is deleted as is. Never joins paragraphs. */
export function deleteAll(state: EditorState, dir: -1 | 1): Transaction {
  const widen = (r: Range): Range => {
    if (r.from !== r.to) {
      return r;
    }

    const $pos = state.doc.resolve(r.from);

    if (dir === -1) {
      return $pos.parentOffset > 0 ? { from: r.from - 1, to: r.from } : r;
    }

    return r.from < $pos.end() ? { from: r.from, to: r.from + 1 } : r;
  };

  const widened = state.apply(setExtraRanges(state.tr, extraRanges(state).map(widen)));

  return editAll(widened, "", widen(state.selection));
}

/** Adds a cursor at `pos`; the current main selection becomes an extra one. */
export function addCursor(state: EditorState, pos: number): Transaction {
  const { from, to } = state.selection;

  const extras = [...extraRanges(state), { from, to }].filter((r) => r.from !== pos || r.to !== pos);

  return setExtraRanges(state.tr.setSelection(TextSelection.create(state.doc, pos)), extras);
}

function caret() {
  const span = document.createElement("span");

  span.className = "mc-caret";

  return span;
}

export function multiCursorPlugin() {
  return new Plugin<Range[]>({
    key,
    state: {
      init: () => [],
      apply(tr, ranges) {
        const set = tr.getMeta(key) as Range[] | undefined;

        if (set) {
          return set;
        }

        // A plain cursor move (arrows, click) leaves a single cursor.
        if (tr.selectionSet && !tr.docChanged) {
          return ranges.length ? [] : ranges;
        }

        return ranges.map((r) => ({ from: tr.mapping.map(r.from, -1), to: tr.mapping.map(r.to, 1) }));
      },
    },
    props: {
      decorations(state) {
        const ranges = extraRanges(state);

        if (!ranges.length) {
          return null;
        }

        return DecorationSet.create(
          state.doc,
          ranges.map((r) =>
            r.from === r.to
              ? Decoration.widget(r.from, caret, { key: `caret-${r.from}` })
              : Decoration.inline(r.from, r.to, { class: "mc-selection" }),
          ),
        );
      },
      handleTextInput(view, from, to, text) {
        if (!extraRanges(view.state).length) {
          return false;
        }

        view.dispatch(editAll(view.state, text, { from, to }));

        return true;
      },
      handlePaste(view, _event, slice) {
        if (!extraRanges(view.state).length) {
          return false;
        }

        view.dispatch(editAll(view.state, slice.content.textBetween(0, slice.content.size, " ")));

        return true;
      },
      handleKeyDown(view, event) {
        if (!extraRanges(view.state).length) {
          return false;
        }

        if (event.key === "Backspace" || event.key === "Delete") {
          view.dispatch(deleteAll(view.state, event.key === "Backspace" ? -1 : 1));

          return true;
        }

        if (event.key === "Escape" || event.key === "Enter" || event.key === "Tab") {
          view.dispatch(setExtraRanges(view.state.tr, []));

          // Esc only drops the cursors; Enter and Tab then do their usual thing.
          return event.key === "Escape";
        }

        return false;
      },
      handleDOMEvents: {
        // Alt+click (VS Code's key) or Ctrl+click adds a cursor. On mousedown, so the browser doesn't
        // move the selection first.
        mousedown(view, event) {
          if (!(event.altKey || event.ctrlKey || event.metaKey) || event.button !== 0) {
            return false;
          }

          const hit = view.posAtCoords({ left: event.clientX, top: event.clientY });

          if (!hit) {
            return false;
          }

          event.preventDefault();

          view.focus();

          view.dispatch(addCursor(view.state, hit.pos));

          return true;
        },
      },
    },
  });
}

/** Runs before the other key handlers, so Backspace and Delete reach every cursor. */
export const MultiCursor = Extension.create({
  name: "multiCursor",
  priority: 1001,
  addProseMirrorPlugins() {
    return [multiCursorPlugin()];
  },
});
