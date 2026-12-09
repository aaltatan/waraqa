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
