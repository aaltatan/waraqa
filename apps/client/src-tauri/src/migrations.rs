use tauri_plugin_sql::{Migration, MigrationKind};

/// Must match DB_URL in src/db/index.ts. A fresh name, so the phase 0 spike databases are never touched.
pub const DB_URL: &str = "sqlite:notes.db";

/// Never edit an applied migration: add a new one instead.
///
/// No FOREIGN KEYs on synced tables on purpose: sync (phase 2) can deliver a note before its group.
pub fn all() -> Vec<Migration> {
    vec![Migration {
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
    }]
}
