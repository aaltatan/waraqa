# 0020 — Notes kept on one device only

Status: **accepted** · 2026-12-08

## Context

Every note syncs. The owner wants to keep some notes on one device only, with syncing still the
default.

## Decision

- A device-local column `notes.local_only` (migration 7, never in a payload), switched by
  **Sync this note** in the note's menu (`setLocalOnly` in `features/notes/notes.ts`).
- The sync store's `rows()` leaves out these notes and their reminders (`SYNCED_ONLY` in
  `features/sync/store.ts`). The engine is unchanged: to it the note is simply gone, so a note
  that had synced goes out as a tombstone and the other devices delete their copy; one that never
  synced sends nothing. Ticking the switch again makes the row reappear, and the engine sends it
  as a new change that brings the note back everywhere (engine test "takes a note kept on one
  device off the others…").
- Tags themselves still sync; the note's tag links don't, because the note isn't in `rows()`.
- Backups keep the flag (older backups without it read as synced).

## Consequences

- The tombstone, like any delete, carries the note's last synced values, and earlier log batches
  and snapshots still hold it until the usual clean-up (ADR 0016) drops them, within about 90 days.
  `shortcut: no immediate wipe of a note's past copies in Drive; add content-free tombstones if that matters.`
- Nothing that arrives from sync deletes the local copy, its tags, versions or reminders
  (`applyRemote` in `features/sync/store.ts`, changed 2026-12-27). Before, any change another
  device had made earlier came back merged with this device's own tombstone and deleted the
  private note here.
- Nothing on the note cards shows that a note is local; the menu does.
