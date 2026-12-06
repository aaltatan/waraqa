# 0010 — Tags, archive, search and backup (phase 5)

Status: **accepted** · 2026-12-04

## Context

Phase 5 adds tags, pin, archive, sort, Arabic-aware search with filters, and a backup file.
Tags have to merge across devices; search has to handle Arabic spelling variants and joined
prefixes; a backup needs a real save/open dialog on Windows and Android.

## Decision

- **Tags** are their own synced entity (`tag`). A note's tags travel inside the note as one
  field per tag, `"tag:<tagId>": true`, each with its own clock. The existing field-level merge
  then handles them with no new merge code: tags added or removed on two devices at once merge
  one by one. On the device they live in `note_tags`.
- **Search** uses an FTS5 table (`notes_fts`, tokenizer `unicode61 remove_diacritics 2`) over
  `normalizeArabic(title + text)`. It is refreshed right before each search (notes whose
  `updated_at` changed are re-indexed), so local edits, synced edits and imports all go through
  one path. The index also stores each Arabic word without a joined prefix (و، ال، وال، بال…)
  and query words drop theirs, so حليب, الحليب and والحليب find each other. Bumping
  `INDEX_VERSION` in `search.ts` rebuilds the whole index.
- **Filters and sort** are plain functions over the loaded notes (`features/search/filter.ts`);
  pinned notes always come first. The sort order is per device. Manual order is left for later.
- **Archive** uses the existing `archivedAt` field: archived notes leave the desktop and the
  main list and show under Archive.
- **Backup** is one JSON file (notes, groups, tags, reminders, settings), saved and opened with
  `tauri-plugin-dialog` + `tauri-plugin-fs` (approved). Import adds missing rows and only takes a
  row where the backup's copy is newer (`updated_at`), so it never deletes or overwrites newer
  edits. Imported rows sync like any local change. Settings have no `updated_at`, so the device's
  current settings are kept and only the backup's missing templates are added (`mergePrefs`):
  restoring an old backup for one note must not turn back language, theme or defaults everywhere.
- **Automatic backups** (added later): once a day, when on (default), the same file goes to
  `<app data>/backups/waraqa-YYYY-MM-DD.json` and all but the newest 7 are deleted. It's insurance
  against a sync or merge bug, so it stays local and doesn't depend on Google Drive. The fs
  permissions for mkdir, readDir and remove are scoped to `$APPDATA/backups` only.

## Consequences

- Searching while typing a و-prefixed word finds it only once the bare part has 3 letters.
- The bare-word rule can add a few extra matches (a word that merely starts with و).
- A backup holds note bodies in plain text: keep the file somewhere private.
- Window positions and other device-local data are not in backups.
