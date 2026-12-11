import { invoke } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import { z } from "zod";
import { execute, select } from "../../db";
import { readText } from "@tauri-apps/plugin-clipboard-manager";
import { createNote, fromText, listNotes, updateNote } from "../notes/notes";
import { saveDevice, useSettings, type Template } from "../settings/settings";
import { fromTemplate } from "../notes/templates";
import { recordNew } from "../notes/undo";
import { getWindow, setWindow, WindowRow } from "./noteWindows";

/** Shows the note on this desktop (creating its window if needed) and remembers it as visible. */
export async function openNote(id: string) {
  await setWindow(id, { visible: true });

  await openWindow(id, await getWindow(id));
}

/** `focus: false` when many notes open at once (restoreVisible): new windows show without taking focus. */
function openWindow(id: string, w: WindowRow | null, focus = true) {
  const geometry =
    w && w.x !== null && w.y !== null && w.width !== null && w.height !== null
      ? { x: w.x, y: w.y, width: w.width, height: w.height, always_on_top: w.always_on_top, rolled_up: w.rolled_up, minimized: w.minimized }
      : null;

  return invoke("open_note", { id, geometry, focus });
}

function visibleGroup() {
  return useSettings.getState().device.visibleGroup;
}

/**
 * Opens every note marked visible on this device, limited to the group shown on the desktop.
 * Returns how many there were.
 */
export async function restoreVisible(): Promise<number> {
  // One query for all windows (already marked visible), then request them all at once instead of one by one.
  const rows = await select(
    WindowRow,
    `SELECT w.* FROM notes n JOIN note_windows w ON w.note_id = n.id
     WHERE w.visible = 1 AND n.trashed_at IS NULL AND n.archived_at IS NULL AND ($1 IS NULL OR n.group_id = $1)
     ORDER BY n.created_at`,
    [visibleGroup()],
  );

  await Promise.all(rows.map((w) => openWindow(w.note_id, w, false)));

  return rows.length;
}

/** Notes another device just created: shown on this desktop, if they belong to the group shown. */
export async function openCreated(ids: string[]) {
  if (ids.length === 0) {
    return;
  }

  const placeholders = ids.map((_, i) => `$${i + 2}`).join(", ");

  const rows = await select(
    z.object({ id: z.string() }),
    `SELECT id FROM notes WHERE id IN (${placeholders})
     AND trashed_at IS NULL AND archived_at IS NULL AND ($1 IS NULL OR group_id = $1)`,
    [visibleGroup(), ...ids],
  );

  await Promise.all(rows.map((r) => openNote(r.id)));
}

/** Marks every note (in the shown group) visible and opens them all. */
export async function showAll() {
  const active =
    "SELECT id FROM notes WHERE trashed_at IS NULL AND archived_at IS NULL AND ($1 IS NULL OR group_id = $1)";

  await execute(`INSERT OR IGNORE INTO note_windows (note_id, updated_at) SELECT id, $2 FROM (${active})`, [
    visibleGroup(),
    Date.now(),
  ]);

  await execute(`UPDATE note_windows SET visible = 1 WHERE note_id IN (${active})`, [visibleGroup()]);

  await restoreVisible();
}

export function hideAll() {
  return invoke("hide_notes");
}

/** Hides every note on the desktop except this one. */
/** Note menu → Locate in Notes Manager: the manager shows the note's card (app/manager/controller.ts). */
export function locateNote(id: string) {
  return emit(LOCATE, id);
}

export const LOCATE = "manager:locate";

export function hideOthers(id: string) {
  return invoke("hide_notes", { except: id });
}

/** Opens a web search for the text in the browser. */
export function searchWeb(text: string) {
  return invoke("search_web", { text });
}

/**
 * The show/hide-all hotkey: hides the notes when one of them has focus, otherwise brings them to the
 * front (covered or hidden). When no note was on the desktop, it shows every note (in the shown group).
 */
export async function toggleAll() {
  if (await invoke<boolean>("note_focused")) {
    await hideAll();

    return;
  }

  if ((await restoreVisible()) === 0) {
    await showAll();
  }
}

export function bringToFront() {
  return invoke("bring_notes_to_front");
}

/** Focuses the next note on the desktop, so you can go through them from the keyboard. */
export function focusNextNote() {
  return invoke("focus_next_note");
}

export function cascade() {
  return invoke("cascade_notes");
}

/** Shows one group's notes on the desktop (null = all notes). */
export async function showGroup(groupId: string | null) {
  await saveDevice({ visibleGroup: groupId });

  const hidden = (await listNotes()).filter((n) => groupId !== null && n.group_id !== groupId);

  await invoke("close_notes", { ids: hidden.map((n) => n.id) });

  await restoreVisible();
}

/** Creates a note in `groupId` (default: the group shown on the desktop), optionally from a template, and opens it. */
export async function newNote(
  groupId: string | null = useSettings.getState().device.visibleGroup,
  template?: Template,
  body?: ReturnType<typeof fromText>,
) {
  const { prefs } = useSettings.getState();

  const id = await createNote({
    color: prefs.noteColor,
    font_family: prefs.noteFontFamily,
    font_size: prefs.noteFontSize,
    group_id: groupId,
    ...(template && fromTemplate(template)),
    ...body,
  });

  recordNew(id);

  await openNote(id);
}

/** Quick capture: a new note holding the clipboard's text. Does nothing when it holds no text. */
export async function captureClipboard() {
  // readText fails when the clipboard holds an image or nothing at all.
  const text = await readText().catch(() => "");

  if (text.trim()) {
    await newNote(undefined, undefined, fromText(text));
  }
}

export async function trashNote(id: string) {
  await updateNote(id, { trashed_at: Date.now() });

  await invoke("close_notes", { ids: [id] });
}

/** Closes these notes' windows (the notes stay). */
export const closeNotes = (ids: string[]) => invoke("close_notes", { ids });

/** Archived notes leave the desktop; they're kept in the Notes Manager's Archive. */
export async function archiveNote(id: string) {
  await updateNote(id, { archived_at: Date.now() });

  await invoke("close_notes", { ids: [id] });
}

/** The event a rename window sends with the new title (src/app/note/RenameWindow.tsx). */
export const RENAME = "note:rename";

export const Renamed = z.object({ id: z.string(), title: z.string() });

/** Rename (F2) in a small window centered on the screen (windows.rs open_rename). */
export function openRename(id: string, windowTitle: string) {
  return invoke("open_rename", { id, windowTitle });
}
