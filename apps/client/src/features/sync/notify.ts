import { isPermissionGranted, sendNotification } from "@tauri-apps/plugin-notification";
import { z } from "zod";
import { select } from "../../db";
import { translate, type Key } from "../../i18n";
import { notifyAndroid } from "../../lib/androidNotification";
import { hlcNode, hlcNodeOf } from "../../lib/hlc";
import { notificationId } from "../../lib/ids";
import { isMobile } from "../../lib/platform";
import { useSettings } from "../settings/settings";
import { deviceId, deviceNames } from "./store";

export type RemoteChange = { id: string; title: string; isNew: boolean; device: string };

export type Notice = { id: number; title: string; body: string; noteId?: string };

/** More changes than this from one round become one summary per device. */
const MAX_NOTICES = 3;

/**
 * The notifications for notes another device changed: one per note, or a summary per device when
 * there are many. Each note keeps one notification id, so a note edited again replaces its own.
 */
export function describeChanges(
  changes: RemoteChange[],
  t: (key: Key, vars?: Record<string, string>) => string,
): Notice[] {
  if (changes.length <= MAX_NOTICES) {
    return changes.map((c) => ({
      id: notificationId(`sync:${c.id}`),
      title: c.title || t("note.untitled"),
      body: t(c.isNew ? "sync.notifyNew" : "sync.notifyEdited", { device: c.device }),
      noteId: c.id,
    }));
  }

  const byDevice = new Map<string, RemoteChange[]>();

  for (const c of changes) {
    byDevice.set(c.device, [...(byDevice.get(c.device) ?? []), c]);
  }

  return [...byDevice].map(([device, list]) => ({
    id: notificationId(`sync-device:${device}`),
    title: t("sync.notifyMany", { count: String(list.length), device }),
    body: list.map((c) => c.title || t("note.untitled")).join(" · "),
  }));
}

const ChangedNote = z.object({ id: z.string(), title: z.string(), hlc: z.string() });

/**
 * After a sync brought note changes: tells the user, unless they're looking at the app (`watching`,
 * where the notes update in front of them) or turned it off.
 */
export async function notifyRemote(ids: string[], created: string[], watching: () => Promise<boolean>) {
  const { device, prefs } = useSettings.getState();

  if (!device.notifyRemote || ids.length === 0 || (await watching()) || !(await isPermissionGranted())) {
    return;
  }

  const placeholders = ids.map((_, i) => `$${i + 1}`).join(", ");

  const rows = await select(
    ChangedNote,
    `SELECT n.id, n.title, e.hlc FROM notes n JOIN sync_entities e ON e.id = n.id
     WHERE n.id IN (${placeholders}) AND n.trashed_at IS NULL`,
    ids,
  );

  const [names, own] = await Promise.all([deviceNames(), deviceId()]);

  const changes = rows
    // A change this device made itself (merged back from another one) isn't news.
    .filter((r) => hlcNodeOf(r.hlc) !== hlcNode(own))
    .map((r) => ({
      id: r.id,
      title: r.title,
      isNew: created.includes(r.id),
      device: names[hlcNodeOf(r.hlc)] ?? translate(prefs.language, "conflict.anotherDevice"),
    }));

  const notices = describeChanges(changes, (key, vars) => translate(prefs.language, key, vars));

  if (isMobile) {
    await notifyAndroid(notices.map(({ noteId, ...n }) => ({ ...n, ...(noteId && { group: `note:${noteId}` }) })));

    return;
  }

  for (const n of notices) {
    sendNotification({ id: n.id, title: n.title, body: n.body });
  }
}
