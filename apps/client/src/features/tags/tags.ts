import { z } from "zod";
import { execute, select, update } from "../../db";
import { notifyChange } from "../../lib/events";
import { uuidv7 } from "../../lib/ids";

export const TagRow = z.object({
  id: z.string(),
  name: z.string(),
  color: z.string().nullable(),
  created_at: z.number(),
  updated_at: z.number(),
});

export type Tag = z.infer<typeof TagRow>;

export function listTags(): Promise<Tag[]> {
  return select(TagRow, "SELECT * FROM tags ORDER BY name COLLATE NOCASE");
}

/** Every note's tag ids. */
export async function listNoteTags(): Promise<Map<string, string[]>> {
  const rows = await select(
    z.object({ note_id: z.string(), tag_id: z.string() }),
    "SELECT nt.note_id, nt.tag_id FROM note_tags nt JOIN tags t ON t.id = nt.tag_id",
  );

  const byNote = new Map<string, string[]>();

  for (const r of rows) {
    byNote.set(r.note_id, [...(byNote.get(r.note_id) ?? []), r.tag_id]);
  }

  return byNote;
}

/** The tag with this name (any case), made if it doesn't exist yet. */
export async function ensureTag(name: string): Promise<string> {
  const [existing] = await select(TagRow, "SELECT * FROM tags WHERE name = $1 COLLATE NOCASE", [name]);

  if (existing) {
    return existing.id;
  }

  const id = uuidv7();

  const now = Date.now();

  await execute("INSERT INTO tags (id, name, created_at, updated_at) VALUES ($1, $2, $3, $3)", [id, name, now]);

  await notifyChange({ type: "tag", id });

  return id;
}

export async function renameTag(id: string, name: string) {
  await update("tags", "id", id, { name, updated_at: Date.now() }, ["name", "updated_at"]);

  await notifyChange({ type: "tag", id });
}

/** Deletes the tag and takes it off every note. */
export async function deleteTag(id: string) {
  await execute("UPDATE notes SET updated_at = $1 WHERE id IN (SELECT note_id FROM note_tags WHERE tag_id = $2)", [
    Date.now(),
    id,
  ]);

  await execute("DELETE FROM note_tags WHERE tag_id = $1", [id]);

  await execute("DELETE FROM tags WHERE id = $1", [id]);

  await notifyChange({ type: "tag", id });

  await notifyChange({ type: "note" });
}

export async function setNoteTag(noteId: string, tagId: string, on: boolean) {
  await execute(
    on
      ? "INSERT OR IGNORE INTO note_tags (note_id, tag_id) VALUES ($1, $2)"
      : "DELETE FROM note_tags WHERE note_id = $1 AND tag_id = $2",
    [noteId, tagId],
  );

  // Bumped so sort-by-updated and the search index see the change.
  await execute("UPDATE notes SET updated_at = $1 WHERE id = $2", [Date.now(), noteId]);

  await notifyChange({ type: "note", id: noteId });
}
