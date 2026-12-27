import { AllSelection, Plugin, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Extension } from "@tiptap/react";
import { extraRanges, setExtraRanges, type Range } from "./multiCursor";

/** Without the spaces at the end: double-clicking a word on Windows also selects the space after it. */
function trimEnd(state: EditorState, { from, to }: Range): Range {
  let end = to;

  while (end > from && /^\s$/.test(state.doc.textBetween(end - 1, end))) {
    end--;
  }

  return { from, to: end > from ? end : to };
}

/**
 * Typing `text` over a selection: when it opens one of `pairs` (two characters each: opening, closing),
 * puts the pair around the selection, and around every multi-cursor selection, and keeps them selected.
 * Null when there is nothing to wrap, so the text is typed as usual.
 */
export function wrapSelection(state: EditorState, text: string, pairs: string[]): Transaction | null {
  const { selection, doc, schema, tr } = state;

  const [open, close] = pairs.map((p) => [...p]).find(([first]) => first === text) ?? [];

  if (!open || !close || !(selection instanceof TextSelection || selection instanceof AllSelection)) {
    return null;
  }

  // Ctrl+A selects the note itself; this is the text inside it.
  const main = trimEnd(state, TextSelection.between(selection.$from, selection.$to));

  const extras = extraRanges(state).map((r) => trimEnd(state, r));

  const ranges = [main, ...extras].sort((a, b) => a.from - b.from);

  if (ranges.every((r) => r.from === r.to)) {
    return null;
  }

  const code = schema.marks.code;

  // Typing `word` makes inline code, so wrapping in backticks does too (in a code block they stay as typed).
  if (code && open === "`" && close === "`" && doc.resolve(main.from).parent.type.allowsMarkType(code)) {
    ranges.forEach((r) => tr.addMark(r.from, r.to, code.create()));

    tr.setSelection(TextSelection.create(tr.doc, main.from, main.to));

    return setExtraRanges(tr, extras).scrollIntoView();
  }

  // Last first, so each insert leaves the positions of the ones still to do alone.
  for (const { from, to } of [...ranges].reverse()) {
    // The pair looks like the text it touches (bold, colored, …).
    const first = doc.resolve(from < to ? from + 1 : from).marks();

    tr.insert(to, schema.text(close, doc.resolve(to).marks()));

    tr.insert(from, schema.text(open, first));
  }

  const moved = (r: Range): Range => {
    const by = ranges.indexOf(r) * (open.length + close.length) + open.length;

    return { from: r.from + by, to: r.to + by };
  };

  const { from, to } = moved(main);

  tr.setSelection(TextSelection.create(tr.doc, from, to));

  return setExtraRanges(tr, extras.map(moved)).scrollIntoView();
}

/** Runs before MultiCursor, which would replace the selections with the typed character. */
export const WrapSelection = Extension.create<{ pairs: () => string[] }>({
  name: "wrapSelection",
  priority: 1002,

  addOptions() {
    return { pairs: () => [] };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handleTextInput: (view, _from, _to, text) => {
            const tr = wrapSelection(view.state, text, this.options.pairs());

            if (tr) {
              view.dispatch(tr);
            }

            return tr !== null;
          },
        },
      }),
    ];
  },
});
