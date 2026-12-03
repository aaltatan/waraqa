import { useEffect, useMemo, useRef } from "react";
import { useEditor, type Editor } from "@tiptap/react";
import { titleFromText, updateNote, type Note } from "../features/notes/notes";
import { useSettings } from "../features/settings/settings";
import { translate } from "../i18n";
import { debounce } from "../lib/debounce";
import { noteExtensions } from "./extensions";

function parseContent(json: string): object | undefined {
  try {
    return JSON.parse(json) as object;
  } catch {
    return undefined;
  }
}

/** The TipTap editor for one note: saves edits (debounced) and shows bodies that arrive from sync. */
export function useNoteEditor(note: Note) {
  const { id } = note;

  // The body this editor last loaded or saved; any other body in the row came from elsewhere (sync).
  const shownContent = useRef(note.content);

  const save = useMemo(
    () =>
      // eslint-disable-next-line react-hooks/refs -- the ref is written when the debounced save runs, never during render
      debounce((editor: Editor) => {
        const text = editor.getText({ blockSeparator: "\n" });

        const content = JSON.stringify(editor.getJSON());

        shownContent.current = content;

        void updateNote(id, {
          content,
          content_text: text,
          title: titleFromText(text),
        });
      }, 400),
    [id],
  );

  const editor = useEditor({
    extensions: noteExtensions(() => translate(useSettings.getState().prefs.language, "note.placeholder")),
    content: parseContent(note.content),
    textDirection: "auto",
    // A new (empty) note should take typing right away, e.g. straight after the new-note hotkey.
    autofocus: note.content_text === "" ? "end" : false,
    onUpdate: ({ editor: e }) => save(e),
  });

  useEffect(() => {
    if (!editor || note.content === shownContent.current) {
      return;
    }

    shownContent.current = note.content;

    editor.commands.setContent(parseContent(note.content) ?? "", { emitUpdate: false });
  }, [editor, note.content]);

  return { editor, save };
}
