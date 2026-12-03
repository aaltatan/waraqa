# 0011 — Version history (phase 6)

Status: **accepted** · 2026-12-04

## Context

Phase 6 asks for a way to browse and restore earlier versions of a note, using what's kept in
log batches, snapshots and the local revision cache, and to decide how many versions to keep
when logs are cleaned up.

## Decision

- **History is kept on each device, not read back from OneDrive.** Log batches are deleted once
  every device has read them, snapshots hold only the latest version, and after end-to-end
  encryption (phase 7) reading them would need the key anyway. So each device saves earlier
  bodies in its own `local_revisions` table (`kind = 'history'`); conflict copies stay
  `kind = 'conflict'`. Log clean-up is unchanged: nothing extra is kept in the cloud.
- **When a version is kept:** just before a note's body is replaced, by typing, by an edit
  arriving from another device, or by a restore. While typing, at most one version per note
  every 10 minutes (so one per editing session). Before a restore (and "use the other version"
  on a conflict) it is always kept, so every restore can be undone. Empty bodies and bodies equal
  to the last version aren't kept (`features/history/keepRule.ts`).
- **How many:** the newest 30 versions per note. Deleting a note forever deletes its versions.
- **UI:** note menu → Version history (Windows note windows and the phone): date, first lines,
  Restore.

## Consequences

- A device only has versions of what it saw: a new device starts with no history.
- Several edits from another device within 10 minutes keep only the first earlier body.
- Versions are local, unencrypted copies on the device (like the notes themselves).
