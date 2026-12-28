use tauri_plugin_sql::{Migration, MigrationKind};

/// Must match DB_URL in src/db/index.ts. A fresh name, so the phase 0 spike databases are never touched.
pub const DB_URL: &str = "sqlite:notes.db";

/// Never edit an applied migration: add a new one instead.
///
/// No FOREIGN KEYs on synced tables on purpose: sync (phase 2) can deliver a note before its group.
pub fn all() -> Vec<Migration> {
    vec![
    Migration {
        version: 1,
        description: "phase 1 local schema",
        sql: "
            CREATE TABLE groups (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                color TEXT NOT NULL,
                sort_order INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );

            CREATE TABLE notes (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL DEFAULT '',
                content TEXT NOT NULL,
                content_text TEXT NOT NULL DEFAULT '',
                color TEXT NOT NULL,
                text_color TEXT,
                font_family TEXT NOT NULL,
                font_size INTEGER NOT NULL,
                group_id TEXT,
                pinned INTEGER NOT NULL DEFAULT 0,
                archived_at INTEGER,
                trashed_at INTEGER,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );

            CREATE INDEX notes_group ON notes(group_id);

            CREATE TABLE reminders (
                id TEXT PRIMARY KEY,
                note_id TEXT NOT NULL,
                fire_at INTEGER NOT NULL,
                tz TEXT NOT NULL,
                rrule TEXT,
                snoozed_until INTEGER,
                done_at INTEGER,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );

            CREATE INDEX reminders_note ON reminders(note_id);

            -- Synced preferences: one JSON row.
            CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

            -- Device-local only, never synced.
            CREATE TABLE device_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

            CREATE TABLE note_windows (
                note_id TEXT PRIMARY KEY,
                x INTEGER, y INTEGER, width INTEGER, height INTEGER,
                monitor_name TEXT,
                visible INTEGER NOT NULL DEFAULT 1,
                rolled_up INTEGER NOT NULL DEFAULT 0,
                opacity REAL NOT NULL DEFAULT 1,
                always_on_top INTEGER NOT NULL DEFAULT 0,
                z_order INTEGER NOT NULL DEFAULT 0,
                updated_at INTEGER NOT NULL
            );
        ",
        kind: MigrationKind::Up,
    },
    Migration {
        version: 2,
        description: "phase 2 sync",
        sql: "
            -- The latest version of every synced entity as this device knows it: fields plus a clock
            -- per field (JSON). The expanded tables above are what the UI reads.
            CREATE TABLE sync_entities (
                id TEXT PRIMARY KEY,
                type TEXT NOT NULL,
                hlc TEXT NOT NULL,
                deleted INTEGER NOT NULL,
                doc TEXT NOT NULL
            );

            -- Device-local only, never synced.
            -- Changes waiting for upload: one row per entity, holding its newest envelope.
            CREATE TABLE outbox (
                entity_id TEXT PRIMARY KEY,
                hlc TEXT NOT NULL,
                envelope TEXT NOT NULL,
                created_at INTEGER NOT NULL
            );

            CREATE TABLE sync_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);

            -- Note bodies that lost to a concurrent edit on another device.
            CREATE TABLE local_revisions (
                id TEXT PRIMARY KEY,
                note_id TEXT NOT NULL,
                content TEXT NOT NULL,
                content_text TEXT NOT NULL,
                hlc TEXT NOT NULL,
                created_at INTEGER NOT NULL
            );

            CREATE INDEX local_revisions_note ON local_revisions(note_id);

            -- Device-local: set when a concurrent edit was kept aside; the note shows a banner.
            ALTER TABLE notes ADD COLUMN has_conflict INTEGER NOT NULL DEFAULT 0;
        ",
        kind: MigrationKind::Up,
    },
    Migration {
        version: 3,
        description: "phase 5 tags and search",
        sql: "
            CREATE TABLE tags (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                color TEXT,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );

            -- A note's tag set; synced as part of the note (one field per tag).
            CREATE TABLE note_tags (
                note_id TEXT NOT NULL,
                tag_id TEXT NOT NULL,
                PRIMARY KEY (note_id, tag_id)
            );

            CREATE INDEX note_tags_tag ON note_tags(tag_id);

            -- Device-local search index over normalized title + text (src/features/search). stamp =
            -- the note's updated_at when indexed, so changed notes are found and re-indexed.
            CREATE VIRTUAL TABLE notes_fts USING fts5(
                note_id UNINDEXED,
                stamp UNINDEXED,
                body,
                tokenize = 'unicode61 remove_diacritics 2'
            );
        ",
        kind: MigrationKind::Up,
    },
    Migration {
        version: 4,
        description: "phase 6 version history",
        sql: "
            -- local_revisions now also keeps earlier bodies for version history (device-local).
            -- 'conflict': lost a concurrent edit (the conflict banner); 'history': an earlier version.
            ALTER TABLE local_revisions ADD COLUMN kind TEXT NOT NULL DEFAULT 'conflict';
        ",
        kind: MigrationKind::Up,
    },
    Migration {
        version: 5,
        description: "JetBrains Mono as the note font",
        sql: "
            -- Plain table changes: the next sync round spots them and sends them to the other devices.
            -- updated_at stays, so note lists keep their order.
            UPDATE notes SET font_family = 'JetBrains Mono';

            UPDATE settings SET value = json_set(
                value,
                '$.noteFontFamily', 'JetBrains Mono',
                '$.templates', (
                    SELECT json_group_array(json_set(t.value, '$.fontFamily', 'JetBrains Mono'))
                    FROM json_each(settings.value, '$.templates') AS t
                )
            )
            WHERE key = 'all';
        ",
        kind: MigrationKind::Up,
    },
    Migration {
        version: 6,
        description: "drop settled conflict copies",
        sql: "
            -- Settling a conflict now deletes the copies kept aside; drop those of conflicts settled before.
            DELETE FROM local_revisions
            WHERE kind = 'conflict' AND note_id IN (SELECT id FROM notes WHERE has_conflict = 0);
        ",
        kind: MigrationKind::Up,
    },
    Migration {
        version: 7,
        description: "notes kept on this device only",
        sql: "
            -- Device-local, never synced: the sync scan skips these notes and their reminders (ADR 0020).
            ALTER TABLE notes ADD COLUMN local_only INTEGER NOT NULL DEFAULT 0;
        ",
        kind: MigrationKind::Up,
    },
    Migration {
        version: 8,
        description: "locked notes",
        sql: "
            -- Synced: a locked note can't be typed in on any device.
            ALTER TABLE notes ADD COLUMN locked INTEGER NOT NULL DEFAULT 0;
        ",
        kind: MigrationKind::Up,
    },
    Migration {
        version: 9,
        description: "notes minimized to a dot",
        sql: "
            -- Device-local, like rolled_up: the window shows only a small dot of the note's color.
            ALTER TABLE note_windows ADD COLUMN minimized INTEGER NOT NULL DEFAULT 0;
        ",
        kind: MigrationKind::Up,
    },
    Migration {
        version: 10,
        description: "paper textures",
        sql: "
            -- Synced: dots, lines or grid behind a note's text; NULL is plain.
            ALTER TABLE notes ADD COLUMN paper TEXT;
        ",
        kind: MigrationKind::Up,
    },
    Migration {
        version: 11,
        description: "manual note order",
        sql: "
            -- Synced: the note's place in the manual sort, smallest first; NULL until it's moved (newest first).
            ALTER TABLE notes ADD COLUMN sort_order REAL;
        ",
        kind: MigrationKind::Up,
    },
    Migration {
        version: 12,
        description: "notes with placeholders",
        sql: "
            -- Synced: {{name}} in the note's text is a placeholder (ADR 0024).
            ALTER TABLE notes ADD COLUMN fill_in INTEGER NOT NULL DEFAULT 0;
        ",
        kind: MigrationKind::Up,
    }]
}
