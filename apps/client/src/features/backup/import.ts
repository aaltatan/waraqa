import { open } from "@tauri-apps/plugin-dialog";
import { BaseDirectory, copyFile, exists, mkdir, readTextFile, remove } from "@tauri-apps/plugin-fs";
import Database from "@tauri-apps/plugin-sql";
import { z } from "zod";
import { execute, select } from "../../db";
import { notifyChange } from "../../lib/events";
import { uuidv7 } from "../../lib/ids";
import { titleFromText } from "../notes/notes";
import { useSettings } from "../settings/settings";
import { ensureTag } from "../tags/tags";
import { bodyOf, fromKeep, fromStickyNotes, StickyRow, type Imported } from "./importers";

/**
 * Adds notes from another app as new notes (new ids; synced like any local edit). They go to the
 * Notes Manager, not onto the desktop. A note already imported (same creation time and text) is
 * skipped, so importing the same files twice adds nothing. Returns how many were added.
 */
export async function importNotes(notes: Imported[]): Promise<number> {
  const { prefs } = useSettings.getState();

  const Existing = z.object({ created_at: z.number(), content_text: z.string() });

  const seen = new Set(
    (await select(Existing, "SELECT created_at, content_text FROM notes")).map((r) => `${r.created_at}|${r.content_text}`),
  );

  let added = 0;

  for (const note of notes) {
    const { content, text } = bodyOf(note);

    const key = `${note.createdAt}|${text}`;

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);

    const id = uuidv7();

    await execute(
      `INSERT INTO notes (id, title, content, content_text, color, font_family, font_size, pinned, archived_at, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        id,
        titleFromText(text),
        JSON.stringify(content),
        text,
        note.color,
        prefs.noteFontFamily,
        prefs.noteFontSize,
        Number(note.pinned),
        note.archived ? note.updatedAt : null,
        note.createdAt,
        note.updatedAt,
      ],
    );

    for (const label of note.labels) {
      await execute("INSERT OR IGNORE INTO note_tags (note_id, tag_id) VALUES ($1, $2)", [id, await ensureTag(label)]);
    }

    added++;
  }

  if (added > 0) {
    await notifyChange({ type: "note" });
  }

  return added;
}

/** Google Takeout → Keep: the user picks the note files (one .json per note). Null if cancelled. */
export async function importFromKeep(): Promise<number | null> {
  const paths = await open({ multiple: true, directory: false, filters: [{ name: "Google Keep", extensions: ["json"] }] });

  if (!paths) {
    return null;
  }

  const notes: Imported[] = [];

  for (const path of paths) {
    try {
      const note = fromKeep(JSON.parse(await readTextFile(path)));

      if (note) {
        notes.push(note);
      }
    } catch {
      // Not a Keep note (Takeout has other files too): skip it.
    }
  }

  return importNotes(notes);
}

/** Where the Windows 10/11 Sticky Notes app keeps its notes, under %LOCALAPPDATA%. */
const STICKY_DIR = "Packages/Microsoft.MicrosoftStickyNotes_8wekyb3d8bbwe/LocalState";

/** The copy we read, under Waraqa's own folder (where the sql plugin opens databases). */
const COPY = "import/plum.sqlite";

/** The database and its write-ahead log: recent notes may still be only in the log. */
const PARTS = ["", "-wal", "-shm"];

async function removeCopies() {
  for (const part of PARTS) {
    if (await exists(COPY + part, { baseDir: BaseDirectory.AppConfig })) {
      await remove(COPY + part, { baseDir: BaseDirectory.AppConfig });
    }
  }
}

/**
 * The notes of Windows' own Sticky Notes app. Its database is copied first and the copy is read:
 * opening another app's live database could change it. Throws "sticky_not_found" without it.
 */
export async function importFromStickyNotes(): Promise<number> {
  if (!(await exists(`${STICKY_DIR}/plum.sqlite`, { baseDir: BaseDirectory.LocalData }))) {
    throw new Error("sticky_not_found");
  }

  await mkdir("import", { baseDir: BaseDirectory.AppConfig, recursive: true });

  await removeCopies();

  try {
    for (const part of PARTS) {
      if (await exists(`${STICKY_DIR}/plum.sqlite${part}`, { baseDir: BaseDirectory.LocalData })) {
        await copyFile(`${STICKY_DIR}/plum.sqlite${part}`, COPY + part, {
          fromPathBaseDir: BaseDirectory.LocalData,
          toPathBaseDir: BaseDirectory.AppConfig,
        });
      }
    }

    const db = await Database.load(`sqlite:${COPY}`);

    let rows: unknown[];

    try {
      rows = await db.select<unknown[]>("SELECT * FROM Note");
    } finally {
      await db.close();
    }

    const now = Date.now();

    const notes = rows.flatMap((r) => {
      const row = StickyRow.safeParse(r);

      return (row.success && fromStickyNotes(row.data, now)) || [];
    });

    return await importNotes(notes);
  } finally {
    await removeCopies();
  }
}
