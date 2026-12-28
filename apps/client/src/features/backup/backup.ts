import { open, save } from "@tauri-apps/plugin-dialog";
import { appDataDir, join } from "@tauri-apps/api/path";
import { BaseDirectory, mkdir, readDir, readTextFile, remove, writeTextFile } from "@tauri-apps/plugin-fs";
import { error as logError } from "@tauri-apps/plugin-log";
import { z } from "zod";
import { execute, select } from "../../db";
import { notifyChange } from "../../lib/events";
import { GroupRow } from "../groups/groups";
import { NoteRow } from "../notes/notes";
import { ReminderRow } from "../reminders/reminders";
import { Prefs, saveDevice, savePrefs, useSettings } from "../settings/settings";
import { TagRow } from "../tags/tags";

/**
 * has_conflict is device-local, so it stays out of backups. local_only goes in, so a restored private
 * note stays private (backups made before it existed have none).
 */
const BackupNote = NoteRow.omit({ has_conflict: true }).extend({
  local_only: z.number().default(0),
  // Missing from backups made before notes could be locked.
  locked: z.number().default(0),
  fill_in: z.number().default(0),
  paper: z.enum(["dots", "lines", "grid"]).nullable().catch(null),
  sort_order: z.number().nullable().default(null),
});

const NoteTag = z.object({ note_id: z.string(), tag_id: z.string() });

export const Backup = z.object({
  app: z.literal("waraqa"),
  version: z.literal(1),
  exportedAt: z.number(),
  notes: z.array(BackupNote),
  groups: z.array(GroupRow),
  tags: z.array(TagRow),
  noteTags: z.array(NoteTag),
  reminders: z.array(ReminderRow),
  settings: Prefs,
});

export type Backup = z.infer<typeof Backup>;

const FILTERS = [{ name: "Waraqa backup", extensions: ["json"] }];

async function buildBackup(): Promise<Backup> {
  return {
    app: "waraqa",
    version: 1,
    exportedAt: Date.now(),
    notes: await select(BackupNote, "SELECT * FROM notes"),
    groups: await select(GroupRow, "SELECT * FROM groups"),
    tags: await select(TagRow, "SELECT * FROM tags"),
    noteTags: await select(NoteTag, "SELECT note_id, tag_id FROM note_tags"),
    reminders: await select(ReminderRow, "SELECT * FROM reminders"),
    settings: useSettings.getState().prefs,
  };
}

/** Inserts the row, or overwrites the existing one only if the backup's copy is newer. */
async function upsert(table: string, row: Record<string, unknown>) {
  // Column names come from the schemas above (Zod drops unknown keys), never from the file.
  const columns = Object.keys(row);

  const placeholders = columns.map((_, i) => `$${i + 1}`).join(", ");

  const updates = columns
    .filter((c) => c !== "id")
    .map((c) => `${c} = excluded.${c}`)
    .join(", ");

  await execute(
    `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${placeholders})
     ON CONFLICT(id) DO UPDATE SET ${updates} WHERE excluded.updated_at > ${table}.updated_at`,
    Object.values(row),
  );
}

/**
 * The preferences to keep after importing: today's ones, plus the backup's templates this device
 * doesn't have. Restoring an old backup must not turn back language, theme or defaults (on every device).
 */
export function mergePrefs(current: Prefs, fromBackup: Prefs): Prefs {
  const have = new Set(current.templates.map((t) => t.id));

  return { ...current, templates: [...current.templates, ...fromBackup.templates.filter((t) => !have.has(t.id))] };
}

/** Adds what's missing and takes newer versions; nothing on this device is deleted. */
async function applyBackup(backup: Backup) {
  for (const g of backup.groups) {
    await upsert("groups", g);
  }

  for (const tag of backup.tags) {
    await upsert("tags", tag);
  }

  for (const n of backup.notes) {
    await upsert("notes", n);
  }

  for (const nt of backup.noteTags) {
    await execute("INSERT OR IGNORE INTO note_tags (note_id, tag_id) VALUES ($1, $2)", [nt.note_id, nt.tag_id]);
  }

  for (const r of backup.reminders) {
    await upsert("reminders", r);
  }

  await savePrefs(mergePrefs(useSettings.getState().prefs, backup.settings));

  for (const type of ["group", "tag", "note", "reminder"] as const) {
    await notifyChange({ type });
  }
}

/** Asks where to save, then writes the backup. Returns the number of notes, or null if cancelled. */
export async function exportBackup(): Promise<number | null> {
  // Local YYYY-MM-DD (Swedish date format); toISOString is UTC, a day off around midnight here.
  const day = new Date().toLocaleDateString("sv");

  const path = await save({ defaultPath: `waraqa-backup-${day}.json`, filters: FILTERS });

  if (!path) {
    return null;
  }

  const backup = await buildBackup();

  await writeTextFile(path, JSON.stringify(backup));

  return backup.notes.length;
}

/** Asks for a backup file and imports it. Throws if it isn't a Waraqa backup; null if cancelled. */
export async function importBackup(): Promise<number | null> {
  const path = await open({ multiple: false, directory: false, filters: FILTERS });

  if (!path) {
    return null;
  }

  const backup = Backup.parse(JSON.parse(await readTextFile(path)));

  await applyBackup(backup);

  return backup.notes.length;
}

const BACKUP_DIR = "backups";

/** Daily automatic backups kept on this device; older ones are deleted. */
const KEEP_BACKUPS = 7;

const DAY = 24 * 3_600_000;

const BACKUP_NAME = /^waraqa-\d{4}-\d{2}-\d{2}\.json$/;

/** Automatic backups to delete: every one but the newest `keep` (names sort by date). */
export function staleBackups(names: string[], keep: number): string[] {
  return names
    .filter((n) => BACKUP_NAME.test(n))
    .sort()
    .reverse()
    .slice(keep);
}

let backingUp: Promise<void> | null = null;

/**
 * Once a day (when on in Settings): a full backup into the app's data folder, keeping the last
 * week. Insurance against a sync or merge bug, or a note deleted by mistake on another device.
 */
export function autoBackup(): Promise<void> {
  backingUp ??= (async () => {
    const { autoBackup: on, lastBackupAt } = useSettings.getState().device;

    if (!on || Date.now() - lastBackupAt < DAY) {
      return;
    }

    const baseDir = BaseDirectory.AppData;

    await mkdir(BACKUP_DIR, { baseDir, recursive: true });

    const day = new Date().toLocaleDateString("sv");

    await writeTextFile(`${BACKUP_DIR}/waraqa-${day}.json`, JSON.stringify(await buildBackup()), { baseDir });

    const names = (await readDir(BACKUP_DIR, { baseDir })).filter((e) => e.isFile).map((e) => e.name);

    for (const name of staleBackups(names, KEEP_BACKUPS)) {
      await remove(`${BACKUP_DIR}/${name}`, { baseDir });
    }

    await saveDevice({ lastBackupAt: Date.now() });
  })()
    .catch((e: unknown) => void logError(`Automatic backup failed: ${String(e)}`))
    .finally(() => {
      backingUp = null;
    });

  return backingUp;
}

/** Where the automatic backups are, to show in Settings. */
export async function backupFolder() {
  return join(await appDataDir(), BACKUP_DIR);
}
