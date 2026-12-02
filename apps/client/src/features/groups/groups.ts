import { z } from "zod";
import { execute, select, update } from "../../db";
import { notifyChange } from "../../lib/events";
import { uuidv7 } from "../../lib/ids";
import { PALETTE_NAMES } from "../notes/colors";

export const GroupRow = z.object({
  id: z.string(),
  name: z.string(),
  color: z.string(),
  sort_order: z.number(),
  created_at: z.number(),
  updated_at: z.number(),
});

export type Group = z.infer<typeof GroupRow>;

export function listGroups(): Promise<Group[]> {
  return select(GroupRow, "SELECT * FROM groups ORDER BY sort_order, name");
}

export async function createGroup(name: string): Promise<string> {
  const id = uuidv7();

  const now = Date.now();

  const count = (await listGroups()).length;

  await execute(
    "INSERT INTO groups (id, name, color, sort_order, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $5)",
    [id, name, PALETTE_NAMES[count % PALETTE_NAMES.length], count, now],
  );

  await notifyChange({ type: "group", id });

  return id;
}

export async function renameGroup(id: string, name: string) {
  await update("groups", "id", id, { name, updated_at: Date.now() }, ["name", "updated_at"]);

  await notifyChange({ type: "group", id });
}

/** Deletes the group; its notes move to "no group". */
export async function deleteGroup(id: string) {
  await execute("UPDATE notes SET group_id = NULL, updated_at = $1 WHERE group_id = $2", [Date.now(), id]);

  await execute("DELETE FROM groups WHERE id = $1", [id]);

  await notifyChange({ type: "group", id });

  await notifyChange({ type: "note" });
}
