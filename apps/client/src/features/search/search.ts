import { z } from "zod";
import { execute, select } from "../../db";
import { bareWord, normalizeArabic, withBareWords } from "../../db/normalize";
import { ftsQuery } from "./filter";

const IndexedRow = z.object({ note_id: z.string(), stamp: z.coerce.string() });

/** Bump when what goes into the index changes: every note is then indexed again. */
const INDEX_VERSION = 3;

const stampOf = (updatedAt: number) => `${updatedAt}.${INDEX_VERSION}`;

const NoteStamp = z.object({ id: z.string(), updated_at: z.number() });

const NoteText = z.object({ title: z.string(), content_text: z.string() });

let running: Promise<void> = Promise.resolve();

/**
 * Brings notes_fts up to date with the notes table: re-indexes notes whose updated_at changed and
 * drops deleted ones. Done before each search instead of on every write, so local edits, synced
 * edits and imports are all covered by one path.
 */
function refreshIndex(): Promise<void> {
  // One refresh at a time, or two could index the same note twice. A failed one doesn't block the next.
  running = running
    .catch(() => undefined)
    .then(async () => {
      const indexed = new Map(
        (await select(IndexedRow, "SELECT note_id, stamp FROM notes_fts")).map((r) => [r.note_id, r.stamp]),
      );

      // Stamps only: the text is read just for the notes that changed.
      const notes = await select(NoteStamp, "SELECT id, updated_at FROM notes");

      for (const n of notes) {
        if (indexed.get(n.id) === stampOf(n.updated_at)) {
          continue;
        }

        const [text] = await select(NoteText, "SELECT title, content_text FROM notes WHERE id = $1", [n.id]);

        // Deleted since the stamps were read: the next refresh drops it from the index.
        if (!text) {
          continue;
        }

        await execute("DELETE FROM notes_fts WHERE note_id = $1", [n.id]);

        await execute("INSERT INTO notes_fts (note_id, stamp, body) VALUES ($1, $2, $3)", [
          n.id,
          stampOf(n.updated_at),
          withBareWords(normalizeArabic(`${text.title}\n${text.content_text}`)),
        ]);
      }

      const live = new Set(notes.map((n) => n.id));

      for (const id of indexed.keys()) {
        if (!live.has(id)) {
          await execute("DELETE FROM notes_fts WHERE note_id = $1", [id]);
        }
      }
    });

  return running;
}

/** Ids of notes whose title or text matches every word of `text`; null for an empty query. */
export async function searchNotes(text: string): Promise<Set<string> | null> {
  // The index holds every word also without its prefix, so bare query words find both forms.
  const query = ftsQuery(normalizeArabic(text).split(/\s+/).map(bareWord).join(" "));

  if (query === null) {
    return null;
  }

  await refreshIndex();

  const rows = await select(
    z.object({ note_id: z.string() }),
    "SELECT note_id FROM notes_fts WHERE notes_fts MATCH $1",
    [query],
  );

  return new Set(rows.map((r) => r.note_id));
}
