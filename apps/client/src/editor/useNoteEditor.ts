import { useEffect, useMemo, useRef } from "react";
import { useEditor, type Editor } from "@tiptap/react";
import { updateNote, type Note } from "../features/notes/notes";
import { useSettings } from "../features/settings/settings";
import { saveConflict } from "../features/sync/store";
import { translate, type Key } from "../i18n";
import { debounce } from "../lib/debounce";
import { parseContent } from "./content";
import { noteExtensions } from "./extensions";
import type { NoteLinkHandlers } from "./noteLink";
import { setIgnoredWords } from "./spelling";

type Body = { content: string; text: string };

/** The TipTap editor for one note: saves edits (debounced) and shows bodies that arrive from sync. */
export function useNoteEditor(note: Note, links: NoteLinkHandlers) {
  const { id } = note;

  // The body this editor last loaded or saved; any other body in the row came from elsewhere (sync).
  const shownContent = useRef(note.content);

  // A body that arrived from sync while the editor had focus: swapping it in would move the caret and
  // drop what was typed since the last save. It's shown on blur, or kept aside if the user saves first.
  const held = useRef<Body | null>(null);

  const save = useMemo(
    () =>
      // eslint-disable-next-line react-hooks/refs -- the refs are written when the debounced save runs, never during render
      debounce((editor: Editor) => {
        const text = editor.getText({ blockSeparator: "\n" });

        const content = JSON.stringify(editor.getJSON());

        shownContent.current = content;

        // This save replaces the body that arrived meanwhile: keep that one aside, so the banner offers it.
        const other = held.current;

        held.current = null;

        void (async () => {
          if (other) {
            await saveConflict(id, other.content, other.text, "");
          }

          await updateNote(id, { content, content_text: text });
        })();
      }, 400),
    [id],
  );

  function show(editor: Editor, body: Body) {
    shownContent.current = body.content;

    // Not undoable: Ctrl+Z must not quietly bring back this device's body over another device's edit.
    editor
      .chain()
      .command(({ tr }) => {
        tr.setMeta("addToHistory", false);

        return true;
      })
      .setContent(parseContent(body.content) ?? "", { emitUpdate: false })
      .run();
  }

  const text = (key: Key) => translate(useSettings.getState().prefs.language, key);

  // Read on each key, so a change in Settings works in notes that are already open.
  const wrapPairs = () => {
    const { prefs } = useSettings.getState();

    return prefs.wrapSelection ? prefs.wrapPairs : [];
  };

  const editor = useEditor({
    extensions: noteExtensions(() => text("note.placeholder"), links, text, wrapPairs),
    content: parseContent(note.content),
    editable: note.locked !== 1,
    textDirection: "auto",
    // A new (empty) note should take typing right away, e.g. straight after the new-note hotkey.
    autofocus: note.content_text === "" ? "end" : false,
    onUpdate: ({ editor: e }) => save(e),
    onBlur: ({ editor: e }) => {
      // Typing that wasn't saved yet goes first; then a body still held (no save replaced it) is shown.
      save.flush();

      const body = held.current;

      held.current = null;

      if (body) {
        show(e, body);
      }
    },
  });

  useEffect(() => {
    editor?.setEditable(note.locked !== 1, false);
  }, [editor, note.locked]);

  const ignoredWords = useSettings((s) => s.device.ignoredWords);

  useEffect(() => {
    if (editor) {
      setIgnoredWords(editor, ignoredWords);
    }
  }, [editor, ignoredWords]);

  useEffect(() => {
    if (!editor || note.content === shownContent.current) {
      return;
    }

    const body = { content: note.content, text: note.content_text };

    if (editor.isFocused) {
      held.current = body;

      return;
    }

    held.current = null;

    show(editor, body);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the stored body changes; content_text changes with it
  }, [editor, note.content]);

  return { editor, save };
}
