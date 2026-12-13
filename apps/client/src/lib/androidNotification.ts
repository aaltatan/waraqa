import { invoke } from "@tauri-apps/api/core";
import type { Schedule } from "@tauri-apps/plugin-notification";

export type AndroidNotice = {
  id: number;
  title: string;
  body: string;
  /** `reminder:<noteId>` or `note:<noteId>`: a tap opens that note (MainActivity.kt). */
  group?: string;
  schedule?: Schedule;
};

/**
 * Shows or schedules notifications through the plugin's `batch` command. Its sendNotification never
 * saves a scheduled one, so it can't be cancelled and is lost when the phone restarts. The plugin
 * saves `sourceJson` and builds the alarm again from it; the copy inside keeps taps working then.
 * Don't add the plugin's `extra` here: receivers re-read the saved JSON with a stricter parser.
 */
export function notifyAndroid(notices: AndroidNotice[]): Promise<void> {
  const notifications = notices.map((notice) => {
    const base = { ...notice, autoCancel: true };

    return { ...base, sourceJson: JSON.stringify({ ...base, sourceJson: JSON.stringify(base) }) };
  });

  return invoke("plugin:notification|batch", { notifications });
}
