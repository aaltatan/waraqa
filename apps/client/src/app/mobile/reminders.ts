import { active, cancel, pending, removeActive, Schedule } from "@tauri-apps/plugin-notification";
import { dueAt, listPending } from "../../features/reminders/reminders";
import { useSettings } from "../../features/settings/settings";
import { translate } from "../../i18n";
import { notifyAndroid } from "../../lib/androidNotification";
import { notificationId } from "../../lib/ids";

/** Marks reminder notifications, so the ones about other devices' changes are left alone. */
const GROUP = "reminder:";

/**
 * Hands every future reminder to Android's alarm system, so it fires even when the app is closed.
 * Runs on start and after every note or reminder change (synced ones too): a reminder that was
 * done, snoozed or moved on another device loses its old alarm and its shown notification here.
 */
export async function scheduleMobileReminders() {
  const lang = useSettings.getState().prefs.language;

  const reminders = await listPending();

  const now = Date.now();

  const shown = new Set(reminders.filter((r) => dueAt(r) <= now).map((r) => notificationId(r.id)));

  const stale = (await active()).filter((n) => n.group?.startsWith(GROUP) && !shown.has(n.id));

  if (stale.length > 0) {
    await removeActive(stale.map((n) => ({ id: n.id, tag: n.tag })));
  }

  const scheduled = await pending();

  if (scheduled.length > 0) {
    await cancel(scheduled.map((n) => n.id));
  }

  // Past ones already rang (or are shown in the app); Android can't schedule into the past.
  const future = reminders.filter((r) => dueAt(r) > now);

  if (future.length === 0) {
    return;
  }

  await notifyAndroid(
    future.map((r) => ({
      id: notificationId(r.id),
      title: r.title || translate(lang, "note.untitled"),
      body: translate(lang, "reminder.due"),
      group: `${GROUP}${r.note_id}`,
      schedule: Schedule.at(new Date(dueAt(r)), false, true),
    })),
  );
}
