import type { Mark } from "@tiptap/pm/model";
import type { Editor } from "@tiptap/react";
import { textToDoc } from "./content";

/** The current date and time in the UI language, for "Insert date and time". */
export function formatNow(lang: string, now = new Date()) {
  return new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" }).format(now);
}

export function insertDateTime(editor: Editor, lang: string) {
  editor.chain().focus().insertContent(formatNow(lang)).run();
}

/** Pastes text without its formatting: one paragraph per line, as Ctrl+Shift+V does. */
export function pastePlain(editor: Editor, text: string) {
  if (text) {
    editor.chain().focus().insertContent(textToDoc(text).content).run();
  }
}

export type Case = "upper" | "lower" | "title";

/** `text` in another case; `afterLetter` says whether the text before it ends inside a word (for title case). */
export function recase(text: string, to: Case, afterLetter = false) {
  if (to === "upper") {
    return text.toLocaleUpperCase();
  }

  if (to === "lower") {
    return text.toLocaleLowerCase();
  }

  let inWord = afterLetter;

  return Array.from(text, (ch) => {
    const letter = /[\p{L}\p{N}'’]/u.test(ch);

    const out = letter ? (inWord ? ch.toLocaleLowerCase() : ch.toLocaleUpperCase()) : ch;

    inWord = letter;

    return out;
  }).join("");
}

/** Changes the selected text's case, keeping its formatting. */
export function changeCase(editor: Editor, to: Case) {
  editor
    .chain()
    .focus()
    .command(({ state, tr }) => {
      const { from, to: end } = state.selection;

      const parts: { from: number; to: number; text: string; marks: readonly Mark[] }[] = [];

      let afterLetter = false;

      state.doc.nodesBetween(from, end, (node, pos) => {
        if (node.isTextblock && pos + 1 >= from) {
          // A new paragraph starts a new word.
          afterLetter = false;
        }

        if (!node.isText || !node.text) {
          return true;
        }

        const start = Math.max(from, pos);

        const stop = Math.min(end, pos + node.nodeSize);

        const before = node.text.slice(0, start - pos);

        const text = recase(node.text.slice(start - pos, stop - pos), to, afterLetter || /[\p{L}\p{N}'’]$/u.test(before));

        afterLetter = /[\p{L}\p{N}'’]$/u.test(text);

        parts.push({ from: start, to: stop, text, marks: node.marks });

        return false;
      });

      // Backwards, so earlier positions stay right even when a word changes length (ß → SS).
      for (const p of parts.reverse()) {
        tr.replaceWith(p.from, p.to, state.schema.text(p.text, p.marks));
      }

      return parts.length > 0;
    })
    .run();
}
