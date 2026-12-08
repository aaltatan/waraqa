import { autoBackup } from "../../features/backup/backup";
import { loadSettings } from "../../features/settings/settings";
import { notifyRemote } from "../../features/sync/notify";
import { startSync, syncNow, syncSoon } from "../../features/sync/sync";
import { debounce } from "../../lib/debounce";
import { onChange } from "../../lib/events";
import { scheduleMobileReminders } from "./reminders";

/** Android's counterpart of startDesktop: settings, reminders, and sync after edits and whenever the app comes back. */
export async function startMobile() {
  document.documentElement.classList.add("mobile");

  await loadSettings();

  // Typing saves often; one reschedule per burst is enough.
  const reschedule = debounce(() => void scheduleMobileReminders().catch((e: unknown) => console.error(e)), 500);

  reschedule();

  await onChange((change) => {
    if (change.type !== "device" && change.source !== "sync") {
      syncSoon();
    }

    if (change.type === "settings" || change.type === "device") {
      void loadSettings().then(reschedule);
    }

    if (change.type === "note" || change.type === "reminder") {
      reschedule();
    }

    // Shown only if the app is in the background (the sync when leaving it can land after that).
    if (change.type === "note" && change.source === "sync" && change.ids) {
      void notifyRemote(change.ids, change.created ?? [], async () => document.visibilityState === "visible");
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      syncNow();

      // Clears notifications of reminders finished elsewhere while the app slept.
      reschedule();

      void autoBackup();
    } else {
      // Leaving the app: upload the last edits now, before Android freezes it (best effort).
      syncNow();
    }
  });

  void startSync();

  void autoBackup();
}
