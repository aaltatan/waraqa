import { invoke } from "@tauri-apps/api/core";
import { error as logError } from "@tauri-apps/plugin-log";
import { loadSettings } from "../../features/settings/settings";
import { notifyRemote } from "../../features/sync/notify";
import { sqliteStore } from "../../features/sync/store";
import { flushSync, startSync, stop } from "../../features/sync/sync";
import { onChange } from "../../lib/events";

/** Android stops a background job after 10 minutes. */
const LIMIT_MS = 8 * 60_000;

async function round() {
  // The first sync brings every note: that waits for the app, where the user sees it happen.
  if (!(await sqliteStore.state()).started) {
    return;
  }

  await loadSettings();

  const notices: Promise<void>[] = [];

  await onChange((change) => {
    if (change.type === "note" && change.source === "sync" && change.ids) {
      notices.push(notifyRemote(change.ids, change.created ?? [], async () => false));
    }
  });

  await startSync();

  await flushSync(LIMIT_MS);

  stop();

  await Promise.all(notices);
}

/**
 * One sync round with the app closed. Android's background job (SyncCheckWorker.kt) opens this page
 * without a screen, and `invoke` reaches background.rs instead of Tauri.
 */
export async function runBackground() {
  try {
    await round();
  } catch (e) {
    void logError(`Background sync failed: ${String(e)}`);
  } finally {
    await invoke("background_done");
  }
}
