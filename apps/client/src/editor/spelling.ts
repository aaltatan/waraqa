import type { Node } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { Extension, type Editor } from "@tiptap/react";

export type Word = { from: number; to: number; text: string };

/** Letters (with Arabic marks) and digits; an apostrophe only inside the word, as in "don't". */
const WORD = /[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu;

/** How an ignored word is kept and compared. */
export const ignoreKey = (word: string) => word.toLowerCase();

/** The words of one text block; `start` is the position its text starts at. */
function wordsIn(block: Node, start: number): Word[] {
  // One character per inline leaf (e.g. a hard break), so text offsets map 1:1 to positions.
  const text = block.textBetween(0, block.content.size, undefined, "￼");

  return [...text.matchAll(WORD)].map((m) => ({
    from: start + m.index,
    to: start + m.index + m[0].length,
    text: m[0],
  }));
}

/** The word at a position (its edges included), if there is one. */
export function wordAt(doc: Node, pos: number): Word | null {
  const $pos = doc.resolve(pos);

  if (!$pos.parent.isTextblock) {
    return null;
  }

  return wordsIn($pos.parent, $pos.start()).find((w) => w.from <= pos && pos <= w.to) ?? null;
}

/** Every place an ignored word appears. */
export function ignoredWords(doc: Node, ignored: string[]): Word[] {
  const keys = new Set(ignored);

  const found: Word[] = [];

  doc.descendants((node, pos) => {
    if (!node.isTextblock) {
      return true;
    }

    found.push(...wordsIn(node, pos + 1).filter((w) => keys.has(ignoreKey(w.text))));

    return false;
  });

  return found;
}

/** Puts `text` in place of `word`, keeping its formatting; does nothing if the note changed there meanwhile. */
export function replaceWord(editor: Editor, word: Word, text: string) {
  const { doc, tr } = editor.state;

  if (word.to > doc.content.size || doc.textBetween(word.from, word.to) !== word.text) {
    return;
  }

  editor.view.dispatch(tr.insertText(text, word.from, word.to));

  editor.view.focus();
}

const key = new PluginKey<string[]>("ignoredWords");

/** Turns the web view's spell check off on ignored words, so they lose the red underline. */
export const IgnoredWords = Extension.create({
  name: "ignoredWords",
  addProseMirrorPlugins() {
    return [
      new Plugin<string[]>({
        key,
        state: {
          init: () => [],
          apply: (tr, value) => (tr.getMeta(key) as string[] | undefined) ?? value,
        },
        props: {
          decorations(state) {
            const ignored = key.getState(state);

            if (!ignored?.length) {
              return null;
            }

            // shortcut: words are searched again on every redraw; fine for note-sized text.
            return DecorationSet.create(
              state.doc,
              ignoredWords(state.doc, ignored).map((w) => Decoration.inline(w.from, w.to, { spellcheck: "false" })),
            );
          },
        },
      }),
    ];
  },
});

export function setIgnoredWords(editor: Editor, words: string[]) {
  editor.view.dispatch(editor.state.tr.setMeta(key, words));
}
