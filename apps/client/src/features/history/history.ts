import { z } from "zod";
import { execute, select } from "../../db";
import { uuidv7 } from "../../lib/ids";
import { keepRule } from "./keepRule";

export const VersionRow = z.object({
  id: z.string(),
  content: z.string(),
  content_text: z.string(),
  created_at: z.number(),
});

export type Version = z.infer<typeof VersionRow>;

/** Versions kept per note; older ones are dropped. */
const KEEP = 30;

const Body = z.object({ content: z.string(), content_text: z.string() });

/**
 * Saves the note's current body as a version before `next` replaces it (typing, sync or a restore).
 * At most one version per note every 10 minutes while typing; `force` (restores) always keeps it.
 */
export async function keepVersion(noteId: string, next: string, force = false) {
  const [note] = await select(Body, "SELECT content, content_text FROM notes WHERE id = $1", [noteId]);

  if (!note || note.content === next) {
    return;
  }

  const [last] = await select(
    VersionRow,
    `SELECT id, content, content_text, created_at FROM local_revisions
     WHERE note_id = $1 AND kind = 'history' ORDER BY created_at DESC LIMIT 1`,
    [noteId],
  );

  const now = Date.now();

  if (!keepRule(note, last ?? null, now, force)) {
    return;
  }

  // hlc is for conflict copies; a history version doesn't need one.
  await execute(
    `INSERT INTO local_revisions (id, note_id, content, content_text, hlc, created_at, kind)
     VALUES ($1, $2, $3, $4, '', $5, 'history')`,
    [uuidv7(), noteId, note.content, note.content_text, now],
  );

  await execute(
    `DELETE FROM local_revisions WHERE note_id = $1 AND kind = 'history' AND id NOT IN (
       SELECT id FROM local_revisions WHERE note_id = $1 AND kind = 'history' ORDER BY created_at DESC LIMIT $2)`,
    [noteId, KEEP],
  );
}

/** Newest first. */
export function listVersions(noteId: string): Promise<Version[]> {
  return select(
    VersionRow,
    `SELECT id, content, content_text, created_at FROM local_revisions
     WHERE note_id = $1 AND kind = 'history' ORDER BY created_at DESC`,
    [noteId],
  );
}
