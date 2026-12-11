import { invoke } from "@tauri-apps/api/core";
import { message } from "@tauri-apps/plugin-dialog";
import { z } from "zod";
import { select } from "../../db";
import { translate, type Lang } from "../../i18n";
import { hlcNode, hlcNodeOf } from "../../lib/hlc";
import { isMobile } from "../../lib/platform";
import { listGroups } from "../groups/groups";
import { deviceId, deviceNames } from "../sync/store";
import type { Note } from "./notes";

/** Words and characters (spaces included, line breaks not) of a note's plain text. */
export function countText(text: string) {
  return {
    words: text.split(/\s+/u).filter(Boolean).length,
    characters: Array.from(text.replace(/\n/g, "")).length,
  };
}

/** Note menu → Note info: dates, size, group, and the device whose change was synced last. */
export async function showNoteInfo(note: Note, lang: Lang) {
  const t = (key: Parameters<typeof translate>[1], vars?: Parameters<typeof translate>[2]) => translate(lang, key, vars);

  const date = (ms: number) => new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" }).format(ms);

  const [groups, synced, names, own] = await Promise.all([
    listGroups(),
    select(z.object({ hlc: z.string() }), "SELECT hlc FROM sync_entities WHERE id = $1", [note.id]),
    deviceNames(),
    deviceId(),
  ]);

  const node = synced[0] ? hlcNodeOf(synced[0].hlc) : null;

  const device =
    node === null ? null : node === hlcNode(own) ? t("info.thisDevice") : (names[node] ?? t("conflict.anotherDevice"));

  const { words, characters } = countText(note.content_text);

  const lines = [
    `${t("info.created")}: ${date(note.created_at)}`,
    `${t("info.edited")}: ${date(note.updated_at)}`,
    `${t("info.size", { words, characters })}`,
    `${t("info.group")}: ${groups.find((g) => g.id === note.group_id)?.name ?? t("info.noGroup")}`,
    ...(device ? [`${t("info.device")}: ${device}`] : []),
  ];

  const title = note.title || t("note.untitled");

  // On Windows, a box with no owner window (windows.rs show_info), so it opens mid-screen, not over a small note.
  await (isMobile
    ? message(lines.join("\n"), { title, kind: "info" })
    : invoke("show_info", { title, text: lines.join("\n") }));
}
