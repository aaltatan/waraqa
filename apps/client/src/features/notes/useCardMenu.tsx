import type { MouseEvent } from "react";
import { useConfirm } from "../../lib/ConfirmButton";
import { useContextMenu, type MenuItem } from "../../lib/ContextMenu";
import { useT } from "../settings/settings";
import type { Group } from "../groups/groups";
import type { Key } from "../../i18n";
import { deleteNoteForever, duplicateNote, type Note, type NotePatch } from "./notes";
import { changeNote, changeNotes, record, recordNew } from "./undo";
import { mergeNotes } from "./merge";
import { orderAt } from "../search/filter";

/** How a platform opens, archives and trashes a note (the desktop also closes its window). */
export type CardActions = {
  open: (id: string) => void;
  archive: (id: string) => Promise<void>;
  trash: (id: string) => Promise<void>;
};

/**
 * The menu of a note card (right-click on desktop, the ⋮ button on Android): what can be done to a
 * note without opening it. `ordered` is the list as shown while it's in the manual order: it adds Move
 * up and Move down. Render `element` once next to the cards.
 */
export function useCardMenu(mode: "notes" | "archive" | "trash", actions: CardActions, ordered: Note[] = []) {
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

  const moveItems = (note: Note): MenuItem[] => {
    const at = ordered.findIndex((n) => n.id === note.id);

    return ([-1, 1] as const).flatMap((step) => {
      const target = at === -1 ? undefined : ordered[at + step];

      const sort_order = target ? orderAt(ordered, note, target) : null;

      return sort_order === null
        ? []
        : [
            {
              label: t(step === -1 ? "sort.moveUp" : "sort.moveDown"),
              icon: step === -1 ? "up" : "down",
              onSelect: () => void changeNote(note, { sort_order }),
            } satisfies MenuItem,
          ];
    });
  };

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
            ...moveItems(note),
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

/**
 * The actions for several selected notes at once (selection bar on Android and in the Notes
 * Manager). Each change is one undo step; `done` runs after an action is picked (to end the
 * selection). `leave` runs after notes are archived or trashed (the desktop closes their windows).
 * Render `element` once.
 */
export function useBulkMenu(
  mode: "notes" | "archive" | "trash",
  groups: Group[],
  done: () => void,
  leave?: (ids: string[]) => Promise<unknown>,
) {
  const t = useT();

  const menu = useContextMenu();

  const confirm = useConfirm();

  const run = (action: () => Promise<unknown>) => () => {
    void action();

    done();
  };

  const putAway = async (notes: Note[], patch: NotePatch, label: Key) => {
    await changeNotes(notes, patch, label);

    await leave?.(notes.map((n) => n.id));
  };

  const trashItem = (notes: Note[]): MenuItem => ({
    label: t("note.trash"),
    icon: "trash",
    danger: true,
    onSelect: () =>
      confirm.ask({
        title: t("confirm.trashNotes.title", { count: notes.length }),
        message: t("confirm.trashNotes.message"),
        action: t("note.trash"),
        onConfirm: run(() => putAway(notes, { trashed_at: Date.now() }, "undo.trashed")),
      }),
  });

  const groupItems = (notes: Note[]): MenuItem[] =>
    [{ id: null, name: t("manager.ungrouped") }, ...groups].map((g) => ({
      label: g.name,
      icon: g.id === null ? "inbox" : "folder",
      onSelect: run(() => changeNotes(notes, { group_id: g.id })),
    }));

  const items = (e: MouseEvent, notes: Note[]): MenuItem[] => {
    if (mode === "trash") {
      return [
        { label: t("manager.restore"), icon: "restore", onSelect: run(() => changeNotes(notes, { trashed_at: null })) },
        {
          label: t("manager.deleteForever"),
          icon: "trash",
          danger: true,
          onSelect: () =>
            confirm.ask({
              title: t("confirm.deleteNotes.title", { count: notes.length }),
              message: t("confirm.deleteNotes.message"),
              action: t("manager.deleteForever"),
              onConfirm: run(() => Promise.all(notes.map((n) => deleteNoteForever(n.id)))),
            }),
        },
      ];
    }

    if (mode === "archive") {
      return [
        { label: t("note.unarchive"), icon: "restore", onSelect: run(() => changeNotes(notes, { archived_at: null })) },
        trashItem(notes),
      ];
    }

    const allPinned = notes.every((n) => n.pinned === 1);

    return [
      {
        label: allPinned ? t("note.unpin") : t("note.pin"),
        icon: "pin",
        onSelect: run(() => changeNotes(notes, { pinned: allPinned ? 0 : 1 })),
      },
      {
        label: t("select.moveToGroup"),
        icon: "folder",
        // The menu closes and reopens as the group list in the same render.
        onSelect: () => menu.open(e, groupItems(notes)),
      },
      ...(notes.length > 1
        ? ([
            {
              label: t("select.merge"),
              icon: "merge",
              onSelect: run(async () => leave?.(await mergeNotes(notes))),
            },
          ] satisfies MenuItem[])
        : []),
      {
        label: t("note.archive"),
        icon: "archive",
        onSelect: run(() => putAway(notes, { archived_at: Date.now() }, "undo.archived")),
      },
      trashItem(notes),
    ];
  };

  const element = (
    <>
      {menu.element}

      {confirm.element}
    </>
  );

  return { open: (e: MouseEvent, notes: Note[]) => menu.open(e, items(e, notes)), element };
}
