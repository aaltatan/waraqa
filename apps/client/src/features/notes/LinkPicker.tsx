import { useEffect, useState } from "react";
import type { Editor } from "@tiptap/react";
import { insertNoteLink } from "../../editor/noteLink";
import { Palette, usePalette } from "../search/Palette";
import { useT } from "../settings/settings";
import { listNotes, type Note } from "./notes";

/**
 * The note finder inside a note: the picked note becomes a link at the cursor. openPalette() opens it.
 * shortcut: it opens inside the note's window, so it's cramped in a tiny note; give it a window like Rename's if that bothers.
 */
export function LinkPicker({ editor, noteId }: { editor: Editor; noteId: string }) {
  const t = useT();

  const open = usePalette((s) => s.open);

  const [notes, setNotes] = useState<Note[]>([]);

  // Read only when needed: every note on the desktop has one of these.
  useEffect(() => {
    if (open) {
      void listNotes().then((all) => setNotes(all.filter((n) => n.id !== noteId)));
    }
  }, [open, noteId]);

  return (
    <Palette
      notes={notes}
      onOpen={(id) => insertNoteLink(editor, id, notes.find((n) => n.id === id)?.title || t("note.untitled"))}
    />
  );
}
