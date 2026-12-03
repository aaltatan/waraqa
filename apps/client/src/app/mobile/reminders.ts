import { active, cancel, pending, removeActive, Schedule, sendNotification } from "@tauri-apps/plugin-notification";
import { dueAt, listPending } from "../../features/reminders/reminders";
import { useSettings } from "../../features/settings/settings";
import { translate } from "../../i18n";
import { notificationId } from "../../lib/ids";

/**
 * Hands every future reminder to Android's alarm system, so it fires even when the app is closed.
 * Runs on start and after every note or reminder change (synced ones too): a reminder that was
 * done, snoozed or moved on another device loses its old alarm and its shown notification here.
 */
export async function scheduleMobileReminders() {
  const lang = useSettings.getState().prefs.language;

  const reminders = await listPending();

  const now = Date.now();

  const shown = new Set(reminders.filter((r) => dueAt(r) <= now).map((r) => `${r.id}@${dueAt(r)}`));

  const stale = (await active()).filter((n) => !shown.has(`${String(n.extra.reminderId)}@${String(n.extra.dueAt)}`));

  if (stale.length > 0) {
    await removeActive(stale.map((n) => ({ id: n.id, tag: n.tag })));
  }

  const scheduled = await pending();

  if (scheduled.length > 0) {
    await cancel(scheduled.map((n) => n.id));
  }

  for (const r of reminders) {
    const at = dueAt(r);

    // Past ones already rang (or are shown in the app); Android can't schedule into the past.
    if (at <= now) {
      continue;
    }

    sendNotification({
      id: notificationId(r.id),
      title: r.title || translate(lang, "note.untitled"),
      body: translate(lang, "reminder.due"),
      schedule: Schedule.at(new Date(at), false, true),
      extra: { noteId: r.note_id, reminderId: r.id, dueAt: at },
    });
  }
}
