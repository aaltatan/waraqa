import type { Node } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { Extension, type Editor } from "@tiptap/react";

export type Match = { from: number; to: number };

/** Every case-insensitive occurrence of `query` in the note, in document order. Matches don't cross paragraphs. */
export function findMatches(doc: Node, query: string): Match[] {
  const matches: Match[] = [];

  if (!query) {
    return matches;
  }

  const needle = query.toLowerCase();

  doc.descendants((node, pos) => {
    if (!node.isTextblock) {
      return true;
    }

    // One character per inline leaf (e.g. a hard break), so text offsets map 1:1 to positions.
    const text = node.textBetween(0, node.content.size, undefined, "￼").toLowerCase();

    for (let i = text.indexOf(needle); i !== -1; i = text.indexOf(needle, i + needle.length)) {
      matches.push({ from: pos + 1 + i, to: pos + 1 + i + needle.length });
    }

    return false;
  });

  return matches;
}

type FindState = { query: string; current: number };

const findKey = new PluginKey<FindState>("find");

/** Shows the find bar's query: every match highlighted, the current one stronger (see index.css). */
export const FindHighlight = Extension.create({
  name: "findHighlight",
  addProseMirrorPlugins() {
    return [
      new Plugin<FindState>({
        key: findKey,
        state: {
          init: () => ({ query: "", current: -1 }),
          apply: (tr, value) => (tr.getMeta(findKey) as FindState | undefined) ?? value,
        },
        props: {
          decorations(state) {
            const find = findKey.getState(state);

            if (!find?.query) {
              return null;
            }

            // shortcut: matches are searched again on every redraw; fine for note-sized text.
            return DecorationSet.create(
              state.doc,
              findMatches(state.doc, find.query).map((m, i) =>
                Decoration.inline(m.from, m.to, {
                  class: i === find.current ? "find-match find-current" : "find-match",
                }),
              ),
            );
          },
        },
      }),
    ];
  },
});

export function setFindHighlight(editor: Editor, query: string, current: number) {
  editor.view.dispatch(editor.state.tr.setMeta(findKey, { query, current }));
}
