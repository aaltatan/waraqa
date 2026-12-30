import { z } from "zod";
import { execute, select, update } from "../../db";
import { notifyChange } from "../../lib/events";
import { textToDoc } from "../../editor/content";
import { keepVersion } from "../history/history";
import { uuidv7 } from "../../lib/ids";

export const NoteRow = z.object({
  id: z.string(),
  title: z.string(),
  /** ProseMirror JSON. */
  content: z.string(),
  /** Plain text, for previews (and search in phase 5). */
  content_text: z.string(),
  color: z.string(),
  text_color: z.string().nullable(),
  font_family: z.string(),
  font_size: z.number(),
  group_id: z.string().nullable(),
  pinned: z.number(),
  /** 1: read-only, so it can't be changed by accident. */
  locked: z.number(),
  /** 1: {{name}} in the text is a placeholder for "Fill in and copy" (ADR 0024). */
  fill_in: z.number(),
  /** Dots, lines or grid behind the text (see PAPERS); null is plain. */
  paper: z.enum(["dots", "lines", "grid"]).nullable().catch(null),
  /** Place in the manual sort, smallest first; null until the note is moved (see manualOrder). */
  sort_order: z.number().nullable(),
  archived_at: z.number().nullable(),
  trashed_at: z.number().nullable(),
  created_at: z.number(),
  updated_at: z.number(),
  /** Device-local: another device's concurrent edit was kept aside in local_revisions. */
  has_conflict: z.number(),
  /** Device-local: 1 keeps the note (and its reminders) out of sync. */
  local_only: z.number(),
});

export type Note = z.infer<typeof NoteRow>;

const EDITABLE = [
  "title",
  "content",
  "content_text",
  "color",
  "text_color",
  "font_family",
  "font_size",
  "group_id",
  "pinned",
  "locked",
  "fill_in",
  "paper",
  "sort_order",
  "archived_at",
  "trashed_at",
] as const;

export type NotePatch = Partial<Pick<Note, (typeof EDITABLE)[number]>>;

const EMPTY_DOC = JSON.stringify({ type: "doc", content: [{ type: "paragraph" }] });

export function listNotes(): Promise<Note[]> {
  return select(NoteRow, "SELECT * FROM notes ORDER BY updated_at DESC");
}

export async function getNote(id: string): Promise<Note | null> {
  const [note] = await select(NoteRow, "SELECT * FROM notes WHERE id = $1", [id]);

  return note ?? null;
}

type NewNote = Pick<Note, "color" | "font_family" | "font_size" | "group_id"> &
  Partial<Pick<Note, "title" | "content" | "content_text" | "paper" | "fill_in">>;

/** Creates the note and marks it visible on this device's desktop. */
export async function createNote(init: NewNote) {
  const id = uuidv7();

  const now = Date.now();

  await execute(
    `INSERT INTO notes (id, title, content, content_text, color, font_family, font_size, group_id, paper, fill_in, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $10, $11, $9, $9)`,
    [
      id,
      init.title ?? "",
      init.content ?? EMPTY_DOC,
      init.content_text ?? "",
      init.color,
      init.font_family,
      init.font_size,
      init.group_id,
      now,
      init.paper ?? null,
      init.fill_in ?? 0,
    ],
  );

  await execute("INSERT INTO note_windows (note_id, visible, updated_at) VALUES ($1, 1, $2)", [id, now]);

  await notifyChange({ type: "note", id });

  return id;
}

/** A copy of the note (body, look, group and tags); not pinned. */
export async function duplicateNote(note: Note) {
  const id = await createNote(note);

  await execute("INSERT INTO note_tags (note_id, tag_id) SELECT $1, tag_id FROM note_tags WHERE note_id = $2", [
    id,
    note.id,
  ]);

  await notifyChange({ type: "note", id });

  return id;
}

export async function updateNote(id: string, patch: NotePatch) {
  if (patch.content !== undefined) {
    await keepVersion(id, patch.content);
  }
  await update("notes", "id", id, { ...patch, updated_at: Date.now() }, [...EDITABLE, "updated_at"]);

  await notifyChange({ type: "note", id });
}

/**
 * Stops or starts syncing the note. Stopping removes it from the other devices (the next sync round
 * sees it as gone); starting sends it again. updated_at stays, since nothing about the note changed.
 */
export async function setLocalOnly(id: string, localOnly: boolean) {
  await execute("UPDATE notes SET local_only = $1 WHERE id = $2", [Number(localOnly), id]);

  await notifyChange({ type: "note", id });
}

/** Removes the note and everything that hangs off it. Only used from the trash. */
export async function deleteNoteForever(id: string) {
  await execute("DELETE FROM reminders WHERE note_id = $1", [id]);

  await execute("DELETE FROM note_windows WHERE note_id = $1", [id]);

  await execute("DELETE FROM note_tags WHERE note_id = $1", [id]);

  await execute("DELETE FROM local_revisions WHERE note_id = $1", [id]);

  await execute("DELETE FROM notes WHERE id = $1", [id]);

  await notifyChange({ type: "note", id });
}

export async function emptyTrash() {
  const trashed = "SELECT id FROM notes WHERE trashed_at IS NOT NULL";

  await execute(`DELETE FROM reminders WHERE note_id IN (${trashed})`);

  await execute(`DELETE FROM note_windows WHERE note_id IN (${trashed})`);

  await execute(`DELETE FROM note_tags WHERE note_id IN (${trashed})`);

  await execute(`DELETE FROM local_revisions WHERE note_id IN (${trashed})`);

  await execute("DELETE FROM notes WHERE trashed_at IS NOT NULL");

  await notifyChange({ type: "note" });
}

/** Up to five non-empty body lines. */
export function previewLines(text: string) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 5);
}

/**
 * A note body made from plain text (the clipboard, or text shared from another app). The title
 * stays empty, as for any new note: it's set with Rename, not taken from the text.
 */
export function fromText(text: string) {
  const clean = text.replace(/\r\n?/g, "\n").trim();

  return { content: JSON.stringify(textToDoc(clean)), content_text: clean };
}

/** A note body with a picture (a data URL) and, below it, the text that came with it. */
export function fromImage(src: string, text: string) {
  const below = fromText(text);

  const { content } = textToDoc(below.content_text);

  return {
    content: JSON.stringify({ type: "doc", content: [{ type: "image", attrs: { src, alt: "" } }, ...content] }),
    // The picture as the editor writes it (image.ts renderText).
    content_text: `🖼\n${below.content_text}`,
  };
}
