import { Plugin } from "@tiptap/pm/state";
import { Extension, InputRule, type Editor } from "@tiptap/react";

/** A link to another note is an ordinary link with this address (ADR 0021). */
const PREFIX = "waraqa://note/";

export const noteLinkHref = (id: string) => PREFIX + id;

/** The note a link points to, or null for any other link. */
export function noteIdOf(href: string | null | undefined): string | null {
  return href?.startsWith(PREFIX) ? href.slice(PREFIX.length) || null : null;
}

/** Links the selected text to the note, or inserts the note's title as the link. */
export function insertNoteLink(editor: Editor, id: string, title: string) {
  const link = { href: noteLinkHref(id) };

  if (!editor.state.selection.empty) {
    editor.chain().focus().setLink(link).run();

    return;
  }

  editor
    .chain()
    .focus()
    .insertContent([
      { type: "text", text: title, marks: [{ type: "link", attrs: link }] },
      { type: "text", text: " " },
    ])
    .run();
}

export type NoteLinkHandlers = {
  /** The user typed [[: let them pick a note. */
  onPick: () => void;
  onOpen: (id: string) => void;
};

/** Typing [[ asks for a note to link to; clicking a link to a note opens it. */
export const NoteLink = Extension.create<NoteLinkHandlers>({
  name: "noteLink",

  addOptions() {
    return { onPick: () => undefined, onOpen: () => undefined };
  },

  addInputRules() {
    return [
      new InputRule({
        find: /\[\[$/,
        handler: ({ state, range }) => {
          state.tr.delete(range.from, range.to);

          // After this keystroke is handled, so the picker doesn't take the focus in the middle of it.
          setTimeout(() => this.options.onPick());
        },
      }),
    ];
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handleDOMEvents: {
            click: (_view, event) => {
              const anchor = event.target instanceof Element ? event.target.closest("a") : null;

              const id = noteIdOf(anchor?.getAttribute("href"));

              if (id === null) {
                return false;
              }

              // In a locked note the webview would follow the link itself.
              event.preventDefault();

              // Ctrl+click and Alt+click add a cursor (multiCursor.ts); Shift+click selects.
              if (!event.ctrlKey && !event.altKey && !event.shiftKey) {
                this.options.onOpen(id);
              }

              return true;
            },
          },
        },
      }),
    ];
  },
});
