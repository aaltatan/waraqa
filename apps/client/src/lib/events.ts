import { emit, listen } from "@tauri-apps/api/event";
import { z } from "zod";

/** Broadcast to every window after a local write, so each one re-reads what it shows. */
const Change = z.object({
  type: z.enum(["note", "group", "tag", "reminder", "settings", "keyring", "device"]),
  id: z.string().optional(),
  /** Several changed entities (a sync batch); neither id nor ids means "anything may have changed". */
  ids: z.array(z.string()).optional(),
  /** The changed entities another device created (sync only): new notes to show and announce. */
  created: z.array(z.string()).optional(),
  /** "sync": the change came from another device, so open editors must show it. */
  source: z.literal("sync").optional(),
});

export type Change = z.infer<typeof Change>;

const EVENT = "entity:changed";

export function notifyChange(change: Change): Promise<void> {
  return emit(EVENT, change);
}

export function onChange(handler: (change: Change) => void) {
  return listen(EVENT, (e) => {
    const parsed = Change.safeParse(e.payload);

    if (parsed.success) {
      handler(parsed.data);
    }
  });
}
