# 0006 — How the desktop MVP (phase 1) is put together

Status: **accepted** · 2026-12-02

## Context

Phase 1 turns the phase 0 spike into a real local app: notes stored in SQLite, note windows,
a Notes Manager, groups, trash, tray, hotkeys, autostart, single instance and reminders. A few
choices were not spelled out in CLAUDE.md.

## Decision

- **One controller, in the manager window.** The manager page (`app/manager/controller.ts`)
  restores notes at start, owns the tray, the hotkeys and the reminder schedule. Closing the
  manager only hides it to the tray, so the controller keeps running. Note windows only edit
  their own note.
- **Tray built from TypeScript** (`features/desktop/tray.ts`, Tauri's JS tray/menu API), not in
  `tray.rs`. The menu needs translated labels and the live list of groups, which the page
  already has. Rust only gives the page small commands (`windows.rs`: open/close/hide/cascade
  note windows).
- **Reminders fire from Rust** (`reminders.rs`). The page sends the list of open reminders; a
  background thread checks it every second, shows the notification and emits `reminder:due`.
  A page timer could be slowed down while the manager window is hidden. Each (reminder, due
  time) fires once per run, so snoozing (a new due time) fires again and a restart re-fires
  anything still overdue.
- **Fresh database file `notes.db`** with one new migration. The spike databases are left
  alone, so old spike rows can't clash with the new schema.
- **No foreign keys between synced tables.** Sync (phase 2) can deliver a note before its
  group, so the code cleans up instead (deleting a group moves its notes to "no group").
- **Every window keeps up with the others through one event**, `entity:changed`, sent after
  each local write; listeners just re-read what they show.
- **The note title is the first line of the note**, the way paper sticky notes work.
- **One open reminder per note** in the UI (the table allows more, for later).
- **Hide all keeps windows alive** (just hidden), so Show/Hide all is instant and positions stay
  put; closing a single note destroys its window and marks it hidden on this device.

## Consequences

- Links in notes are not opened on click yet: the webview would navigate away, and opening
  the browser needs the opener plugin, which is planned for phase 2 sign-in anyway.
- Hotkeys that another program already holds can't be registered; Settings shows which ones
  failed. (On the development PC the installed Simple Sticky Notes holds `Ctrl+Alt+S`.)
- Fonts are the ones Windows has (Segoe UI and Tahoma both cover Arabic). Bundling an Arabic
  font is still open and matters mostly for Android (phase 3).
