import { z } from "zod";
import { execute, select, update } from "../../db";
import { notifyChange } from "../../lib/events";
import { uuidv7 } from "../../lib/ids";
import { nextOccurrence, parseRule } from "./rrule";

export const ReminderRow = z.object({
  id: z.string(),
  note_id: z.string(),
  /** UTC epoch ms of the (next) occurrence. */
  fire_at: z.number(),
  /** IANA zone the reminder was set in. */
  tz: z.string(),
  rrule: z.string().nullable(),
  snoozed_until: z.number().nullable(),
  done_at: z.number().nullable(),
  created_at: z.number(),
  updated_at: z.number(),
});

export type Reminder = z.infer<typeof ReminderRow>;

const EDITABLE = ["fire_at", "rrule", "snoozed_until", "done_at", "updated_at"] as const;

export function dueAt(reminder: Reminder): number {
  return reminder.snoozed_until ?? reminder.fire_at;
}

/** Headings of the reminders list, in order. */
export const BUCKETS = ["overdue", "today", "tomorrow", "later"] as const;

/** The heading a due time goes under, by calendar day in local time. */
export function bucketOf(due: number, now: Date): (typeof BUCKETS)[number] {
  const midnight = (days: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days).getTime();

  if (due <= now.getTime()) {
    return "overdue";
  }

  return due < midnight(1) ? "today" : due < midnight(2) ? "tomorrow" : "later";
}

/** The note's open reminder (the UI keeps one per note). */
export async function getActiveReminder(noteId: string): Promise<Reminder | null> {
  const [row] = await select(
    ReminderRow,
    "SELECT * FROM reminders WHERE note_id = $1 AND done_at IS NULL ORDER BY created_at DESC LIMIT 1",
    [noteId],
  );

  return row ?? null;
}

async function patch(reminder: Reminder, changes: Partial<Reminder>) {
  await update("reminders", "id", reminder.id, { ...changes, updated_at: Date.now() }, EDITABLE);

  await notifyChange({ type: "reminder", id: reminder.id });
}

export async function saveReminder(noteId: string, fireAt: number, rrule: string | null) {
  const current = await getActiveReminder(noteId);

  if (current) {
    await patch(current, { fire_at: fireAt, rrule, snoozed_until: null });

    return;
  }

  const id = uuidv7();

  const now = Date.now();

  await execute(
    `INSERT INTO reminders (id, note_id, fire_at, tz, rrule, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $6)`,
    [id, noteId, fireAt, Intl.DateTimeFormat().resolvedOptions().timeZone, rrule, now],
  );

  await notifyChange({ type: "reminder", id });
}

export async function removeReminder(reminder: Reminder) {
  await execute("DELETE FROM reminders WHERE id = $1", [reminder.id]);

  await notifyChange({ type: "reminder", id: reminder.id });
}

/** Minutes from `now` until 9:00 tomorrow, local time (the "Tomorrow" snooze). */
export function minutesToTomorrowMorning(now: Date): number {
  const at = new Date(now);

  at.setDate(at.getDate() + 1);

  at.setHours(9, 0, 0, 0);

  return Math.round((at.getTime() - now.getTime()) / 60_000);
}

export function snoozeReminder(reminder: Reminder, minutes: number) {
  return patch(reminder, { snoozed_until: Date.now() + minutes * 60_000 });
}

/** Done: a one-time reminder closes; a repeating one moves to its next occurrence. */
export function completeReminder(reminder: Reminder) {
  const rule = parseRule(reminder.rrule);

  if (!rule) {
    return patch(reminder, { done_at: Date.now() });
  }

  return patch(reminder, { fire_at: nextOccurrence(reminder.fire_at, rule, Date.now()), snoozed_until: null });
}

const PendingRow = ReminderRow.extend({ title: z.string() });

/** Open reminders of notes that aren't in the trash, for the scheduler. */
export function listPending() {
  return select(
    PendingRow,
    `SELECT r.*, n.title FROM reminders r JOIN notes n ON n.id = r.note_id
     WHERE r.done_at IS NULL AND n.trashed_at IS NULL`,
  );
}
