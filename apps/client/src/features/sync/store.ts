import { z } from "zod";
import { execute, select } from "../../db";
import { notifyChange } from "../../lib/events";
import { uuidv7 } from "../../lib/ids";
import { keepVersion } from "../history/history";
import type { Entry, Row, Store, SyncState } from "../../sync/engine";
import { Envelope, TAG_FIELD, toEnvelope } from "../../sync/files";
import type { EntityType } from "../../sync/merge";

/**
 * Synced field ↔ column, per table. Only these columns ever reach a payload: device-local data
 * (note_windows, device_settings, has_conflict, local_only) can't leak into sync.
 */
export const COLUMNS = {
  note: {
    table: "notes",
    map: {
      title: "title",
      content: "content",
      contentText: "content_text",
      color: "color",
      textColor: "text_color",
      fontFamily: "font_family",
      fontSize: "font_size",
      groupId: "group_id",
      pinned: "pinned",
      locked: "locked",
      fillIn: "fill_in",
      paper: "paper",
      sortOrder: "sort_order",
      archivedAt: "archived_at",
      trashedAt: "trashed_at",
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  },
  group: {
    table: "groups",
    map: { name: "name", color: "color", sortOrder: "sort_order", createdAt: "created_at", updatedAt: "updated_at" },
  },
  tag: {
    table: "tags",
    map: { name: "name", color: "color", createdAt: "created_at", updatedAt: "updated_at" },
  },
  reminder: {
    table: "reminders",
    map: {
      noteId: "note_id",
      fireAt: "fire_at",
      tz: "tz",
      rrule: "rrule",
      snoozedUntil: "snoozed_until",
      doneAt: "done_at",
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  },
} as const;

/** The synced preferences are one entity with a fixed id, so every device merges into the same one. */
const SETTINGS_ID = "settings";

/** Likewise one keyring per account (the wrapped encryption key). */
const KEYRING_ID = "keyring";

/** The keyring as this device has it (null: encryption is off). */
export function readKeyring(): Promise<string | null> {
  return readKey("sync_state", "keyring");
}

/** Turning encryption on: the next sync round picks it up as a local change. */
export async function saveKeyring(keyring: string) {
  await writeKey("sync_state", "keyring", keyring);
}

const BOOLEAN_FIELDS = new Set(["pinned", "locked", "fillIn"]);

/**
 * Fields added after release are left out while they hold their default, so notes recorded before
 * stay unchanged (no re-upload of every note) and older app versions see what they always saw.
 */
const OMIT_DEFAULT: Record<string, unknown> = { locked: false, fillIn: false, paper: null, sortOrder: null };

type TableType = keyof typeof COLUMNS;

const TABLE_TYPES = Object.keys(COLUMNS) as TableType[];

/**
 * Notes kept on this device, and their reminders, never reach rows(): the engine sees them as absent,
 * so a note that had synced goes to the other devices as deleted, and one that never synced stays put.
 */
const SYNCED_ONLY: Record<TableType, string> = {
  note: "local_only = 0",
  group: "1",
  tag: "1",
  reminder: "note_id NOT IN (SELECT id FROM notes WHERE local_only = 1)",
};

const AnyRow = z.looseObject({ id: z.string() });

const Value = z.object({ value: z.string() });

const NoteTag = z.object({ note_id: z.string(), tag_id: z.string() });

const Doc = z.object({ fields: z.record(z.string(), z.unknown()), clocks: z.record(z.string(), z.string()) });

const EntityRow = z.object({ id: z.string(), type: z.string(), doc: z.string() });

/** More changed entities than this in one apply: the change event carries no ids (windows reload all). */
const MAX_EVENT_IDS = 50;

const DEFAULT_STATE: SyncState = { started: false, nextSeq: 1, read: {}, lastStatusAt: 0, lastSnapshotAt: 0 };

async function readKey(table: "settings" | "sync_state", key: string): Promise<string | null> {
  const [row] = await select(Value, `SELECT value FROM ${table} WHERE key = $1`, [key]);

  return row?.value ?? null;
}

async function writeKey(table: "settings" | "sync_state", key: string, value: string) {
  await execute(
    `INSERT INTO ${table} (key, value) VALUES ($1, $2) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [key, value],
  );
}

/**
 * Device names by the device part of their clock stamps (hlcNode), so a conflict banner can say where
 * the other version came from. The syncing window writes it; note windows only read it.
 */
export async function deviceNames(): Promise<Record<string, string>> {
  const raw = await readKey("sync_state", "device_names");

  return z
    .record(z.string(), z.string())
    .catch({})
    .parse(raw === null ? {} : JSON.parse(raw));
}

export async function saveDeviceNames(names: Record<string, string>) {
  await writeKey("sync_state", "device_names", JSON.stringify(names));
}

/** This install's id, made on first use (a reinstall is a new device). */
export async function deviceId(): Promise<string> {
  const existing = await readKey("sync_state", "device_id");

  if (existing) {
    return existing;
  }

  const id = uuidv7();

  await writeKey("sync_state", "device_id", id);

  return id;
}

/** The newest clock this device has written or seen, so its clock never goes back after a restart. */
export async function newestHlc(): Promise<string | null> {
  const [row] = await select(z.object({ hlc: z.string().nullable() }), "SELECT MAX(hlc) AS hlc FROM sync_entities");

  return row?.hlc ?? null;
}

async function writeRow(type: TableType, id: string, fields: Record<string, unknown>) {
  const { table, map } = COLUMNS[type];

  const entries = Object.entries(map);

  const columns = ["id", ...entries.map(([, c]) => c)];

  const values = [
    id,
    ...entries.map(([f]) => (BOOLEAN_FIELDS.has(f) ? Number(fields[f] === true) : (fields[f] ?? null))),
  ];

  const placeholders = columns.map((_, i) => `$${i + 1}`).join(", ");

  const updates = columns
    .slice(1)
    .map((c) => `${c} = excluded.${c}`)
    .join(", ");

  await execute(
    `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${placeholders}) ON CONFLICT(id) DO UPDATE SET ${updates}`,
    values,
  );

  if (type === "note") {
    await execute("DELETE FROM note_tags WHERE note_id = $1", [id]);

    for (const field of Object.keys(fields)) {
      if (field.startsWith(TAG_FIELD) && fields[field] === true) {
        await execute("INSERT INTO note_tags (note_id, tag_id) VALUES ($1, $2)", [id, field.slice(TAG_FIELD.length)]);
      }
    }
  }
}

/**
 * Keeps a note body aside and flags the note, so its banner offers it. `hlc` is the clock of the body
 * kept aside; empty for one typed on this device that was never recorded.
 */
export async function saveConflict(noteId: string, content: string, contentText: string, hlc: string) {
  await execute(
    `INSERT INTO local_revisions (id, note_id, content, content_text, hlc, created_at)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [uuidv7(), noteId, content, contentText, hlc, Date.now()],
  );

  await execute("UPDATE notes SET has_conflict = 1 WHERE id = $1", [noteId]);
}

const NoteBody = z.object({ title: z.string(), content: z.string(), content_text: z.string() });

/**
 * A body saved while this round was applying (the editor saves as you type) isn't in the entity copy
 * yet, and writing the incoming version would erase it. If the incoming version keeps the old body,
 * keep the saved one instead (the next round records it as an edit); if it brings a new body, keep the
 * saved one aside as a conflict.
 */
async function keepTyped(id: string, fields: Record<string, unknown>) {
  const [row] = await select(NoteBody, "SELECT title, content, content_text FROM notes WHERE id = $1", [id]);

  const [old] = await select(EntityRow, "SELECT id, type, doc FROM sync_entities WHERE id = $1", [id]);

  if (!row || !old) {
    return;
  }

  const recorded = Doc.parse(JSON.parse(old.doc)).fields.content;

  if (row.content === recorded || row.content === fields.content) {
    return;
  }

  if (fields.content === recorded) {
    fields.title = row.title;

    fields.content = row.content;

    fields.contentText = row.content_text;

    return;
  }

  await saveConflict(id, row.content, row.content_text, "");
}

export const sqliteStore: Store = {
  async rows() {
    const rows = new Map<string, Row>();

    for (const type of TABLE_TYPES) {
      const { table, map } = COLUMNS[type];

      for (const row of await select(AnyRow, `SELECT * FROM ${table} WHERE ${SYNCED_ONLY[type]}`)) {
        const fields: Record<string, unknown> = {};

        for (const [field, column] of Object.entries(map)) {
          const value = BOOLEAN_FIELDS.has(field) ? row[column] === 1 : row[column];

          if (!(field in OMIT_DEFAULT && value === OMIT_DEFAULT[field])) {
            fields[field] = value;
          }
        }

        rows.set(row.id, { type, fields });
      }
    }

    for (const { note_id, tag_id } of await select(NoteTag, "SELECT note_id, tag_id FROM note_tags")) {
      const note = rows.get(note_id);

      if (note?.type === "note") {
        note.fields[TAG_FIELD + tag_id] = true;
      }
    }

    const keyring = await readKeyring();

    if (keyring) {
      rows.set(KEYRING_ID, { type: "keyring", fields: { keyring } });
    }

    const prefs = await readKey("settings", "all");

    if (prefs) {
      rows.set(SETTINGS_ID, { type: "settings", fields: JSON.parse(prefs) as Record<string, unknown> });
    }

    return rows;
  },

  async entries() {
    const entries = new Map<string, Entry>();

    for (const row of await select(EntityRow, "SELECT id, type, doc FROM sync_entities")) {
      entries.set(row.id, { type: row.type as EntityType, doc: Doc.parse(JSON.parse(row.doc)) });
    }

    return entries;
  },

  async saveLocal(changes) {
    for (const { id, envelope, doc } of changes) {
      // Queue first: if the app stops in between, the next scan records the change again.
      await execute(
        `INSERT INTO outbox (entity_id, hlc, envelope, created_at) VALUES ($1, $2, $3, $4)
         ON CONFLICT(entity_id) DO UPDATE SET hlc = excluded.hlc, envelope = excluded.envelope`,
        [id, envelope.hlc, JSON.stringify(envelope), Date.now()],
      );

      await execute("INSERT OR REPLACE INTO sync_entities (id, type, hlc, deleted, doc) VALUES ($1, $2, $3, $4, $5)", [
        id,
        envelope.type,
        envelope.hlc,
        Number(envelope.deleted),
        JSON.stringify(doc),
      ]);
    }
  },

  async applyRemote(changes) {
    const touched = new Map<EntityType, string[]>();

    const created = new Map<EntityType, string[]>();

    for (const { id, type, doc, conflict, isNew } of changes) {
      const envelope = toEnvelope(id, type, doc);

      const { deleted, contentBase, contentBases, ...fields } = doc.fields;

      // Tables first, entity copy second: if the app stops in between, the next scan only re-sends values.
      if (type === "settings") {
        if (!deleted) {
          await writeKey("settings", "all", JSON.stringify(fields));
        }
      } else if (type === "keyring") {
        if (!deleted && typeof fields.keyring === "string") {
          await saveKeyring(fields.keyring);
        }
      } else if (deleted) {
        // A note kept on this device only stays, whatever arrives about the copy others had (ADR 0020).
        await execute(`DELETE FROM ${COLUMNS[type].table} WHERE id = $1 AND ${SYNCED_ONLY[type]}`, [id]);

        if (type === "note") {
          for (const table of ["note_tags", "local_revisions"]) {
            await execute(`DELETE FROM ${table} WHERE note_id = $1 AND note_id NOT IN (SELECT id FROM notes)`, [id]);
          }
        }
      } else {
        if (type === "note") {
          await keepTyped(id, fields);
        }

        if (type === "note" && typeof fields.content === "string") {
          await keepVersion(id, fields.content);
        }

        await writeRow(type, id, fields);
      }

      if (conflict) {
        await saveConflict(id, String(conflict.content), String(conflict.contentText), conflict.clock);
      }

      await execute("INSERT OR REPLACE INTO sync_entities (id, type, hlc, deleted, doc) VALUES ($1, $2, $3, $4, $5)", [
        id,
        type,
        envelope.hlc,
        Number(envelope.deleted),
        JSON.stringify(doc),
      ]);

      // A pending upload of this entity now carries the merged version.
      await execute("UPDATE outbox SET hlc = $1, envelope = $2 WHERE entity_id = $3", [
        envelope.hlc,
        JSON.stringify(envelope),
        id,
      ]);

      touched.set(type, [...(touched.get(type) ?? []), id]);

      if (isNew && !deleted) {
        created.set(type, [...(created.get(type) ?? []), id]);
      }
    }

    for (const [type, ids] of touched) {
      // The ids let open windows re-read only what changed; a big batch (first sync) just says "reload".
      const small = ids.length <= MAX_EVENT_IDS;

      const fresh = created.get(type) ?? [];

      // Counted on its own, so a long catch-up still opens its few new notes (but not a whole import).
      await notifyChange({
        type,
        source: "sync",
        ...(small && { ids }),
        ...(fresh.length <= MAX_EVENT_IDS && { created: fresh }),
      });
    }
  },

  async outbox() {
    const rows = await select(z.object({ envelope: z.string() }), "SELECT envelope FROM outbox ORDER BY created_at");

    return rows.map((r) => Envelope.parse(JSON.parse(r.envelope)));
  },

  async sent(envelopes) {
    for (const e of envelopes) {
      await execute("DELETE FROM outbox WHERE entity_id = $1 AND hlc = $2", [e.id, e.hlc]);
    }
  },

  async state() {
    const raw = await readKey("sync_state", "state");

    return raw ? { ...DEFAULT_STATE, ...(JSON.parse(raw) as Partial<SyncState>) } : { ...DEFAULT_STATE };
  },

  async saveState(state) {
    await writeKey("sync_state", "state", JSON.stringify(state));
  },
};

/** Changes recorded but not uploaded yet (more than 0 for long means this device is offline). */
export async function pendingCount(): Promise<number> {
  const [row] = await select(z.object({ n: z.number() }), "SELECT COUNT(*) AS n FROM outbox");

  return row?.n ?? 0;
}

/** Forgets what this device knows about the cloud copy (on sign-out): the next sign-in starts afresh. */
export async function resetSyncState() {
  await execute("DELETE FROM sync_state WHERE key IN ('state', 'keyring')");

  await execute("DELETE FROM outbox");

  await execute("DELETE FROM sync_entities");
}
