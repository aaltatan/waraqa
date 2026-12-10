import { z } from "zod";
import { execute, select, sqlBool, update } from "../../db";

/** Device-local window state of a note (never synced). Geometry is in physical pixels. */
export const WindowRow = z.object({
  note_id: z.string(),
  x: z.number().nullable(),
  y: z.number().nullable(),
  /** While rolled up these keep the expanded size. */
  width: z.number().nullable(),
  height: z.number().nullable(),
  visible: sqlBool,
  rolled_up: sqlBool,
  /** Shown as a small dot of the note's color; width and height keep the full size. */
  minimized: sqlBool,
  opacity: z.number(),
  always_on_top: sqlBool,
});

export type WindowRow = z.infer<typeof WindowRow>;

const EDITABLE = ["x", "y", "width", "height", "visible", "rolled_up", "minimized", "opacity", "always_on_top"] as const;

export type WindowPatch = Partial<Pick<WindowRow, (typeof EDITABLE)[number]>>;

export async function getWindow(noteId: string): Promise<WindowRow | null> {
  const [row] = await select(WindowRow, "SELECT * FROM note_windows WHERE note_id = $1", [noteId]);

  return row ?? null;
}

export async function setWindow(noteId: string, patch: WindowPatch) {
  // Notes can exist without a row here (e.g. created on another device once sync exists).
  await execute("INSERT OR IGNORE INTO note_windows (note_id, updated_at) VALUES ($1, $2)", [noteId, Date.now()]);

  await update("note_windows", "note_id", noteId, { ...patch, updated_at: Date.now() }, [...EDITABLE, "updated_at"]);
}
