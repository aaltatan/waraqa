import type { MouseEvent } from "react";
import { useConfirm } from "../../lib/ConfirmButton";
import { useContextMenu, type MenuItem } from "../../lib/ContextMenu";
import { useT } from "../settings/settings";
import { deleteNoteForever, duplicateNote, type Note } from "./notes";
import { changeNote, record, recordNew } from "./undo";

/** How a platform opens, archives and trashes a note (the desktop also closes its window). */
export type CardActions = {
  open: (id: string) => void;
  archive: (id: string) => Promise<void>;
  trash: (id: string) => Promise<void>;
};

/**
 * The menu of a note card (right-click on desktop, touch and hold on Android): what can be done to a
 * note without opening it. Render `element` once next to the cards.
 */
export function useCardMenu(mode: "notes" | "archive" | "trash", actions: CardActions) {
  const t = useT();

  const menu = useContextMenu();

  const confirm = useConfirm();

  const askDeleteForever = (note: Note) =>
    confirm.ask({
      title: t("confirm.deleteNote.title"),
      message: t("confirm.deleteNote.message"),
      action: t("manager.deleteForever"),
      onConfirm: () => void deleteNoteForever(note.id),
    });

  const trashItem = (note: Note): MenuItem => ({
    label: t("note.trash"),
    icon: "trash",
    danger: true,
    onSelect: () =>
      confirm.ask({
        title: t("confirm.trashNote.title"),
        message: t("confirm.trashNote.message"),
        action: t("note.trash"),
        onConfirm: () =>
          void actions
            .trash(note.id)
            .then(() => record(note.id, { trashed_at: null }, { trashed_at: Date.now() }, "undo.trashed")),
      }),
  });

  const items = (note: Note): MenuItem[] =>
    mode === "trash"
      ? [
          {
            label: t("manager.restore"),
            icon: "restore",
            onSelect: () => void changeNote(note, { trashed_at: null }),
          },
          { label: t("manager.deleteForever"), icon: "trash", danger: true, onSelect: () => askDeleteForever(note) },
        ]
      : mode === "archive"
        ? [
            {
              label: t("note.unarchive"),
              icon: "restore",
              onSelect: () => void changeNote(note, { archived_at: null }),
            },
            trashItem(note),
          ]
        : [
            { label: t("manager.open"), icon: "open", onSelect: () => actions.open(note.id) },
            {
              label: note.pinned === 1 ? t("note.unpin") : t("note.pin"),
              icon: "pin",
              onSelect: () => void changeNote(note, { pinned: note.pinned === 1 ? 0 : 1 }),
            },
            { label: t("note.duplicate"), icon: "copy", onSelect: () => void duplicateNote(note).then(recordNew) },
            {
              label: t("note.archive"),
              icon: "archive",
              onSelect: () =>
                void actions
                  .archive(note.id)
                  .then(() => record(note.id, { archived_at: null }, { archived_at: Date.now() }, "undo.archived")),
            },
            trashItem(note),
          ];

  const element = (
    <>
      {menu.element}

      {confirm.element}
    </>
  );

  return { open: (e: MouseEvent, note: Note) => menu.open(e, items(note)), askDeleteForever, element };
}
