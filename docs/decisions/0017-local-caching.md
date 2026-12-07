# 0017 — Caching: SQLite is the cache; skip repeated full reads

Status: **accepted** · 2026-12-07

## Context

The owner asked where a cache would fit. The app is offline first, so SQLite already is the local
cache of Google Drive, and a second store of notes would only be a second copy that can disagree.
What did cost time was reading everything again and again:

- Every sync round (every 30 s, even idle) read every synced table and every `sync_entities` row
  to find local edits, and again before merging pulled changes.
- Every search read the text of every note to see which ones the index was missing.
- Every editor save (every ~400 ms while typing) made the Notes Manager and the Android grid read
  every note again, full body included.
- Every change pulled by sync made every open note window re-read its note.

## Decision

No new cache store. Keep data in SQLite; keep only throwaway, rebuildable copies in memory, and
use the change events every write already sends (`entity:changed`) to know what to read again.

- **Sync:** the scheduler keeps a "something changed" flag, set by local change events, "Sync
  now", quitting and a failed round. The engine asks it (`sync({ localChanged })`) before
  scanning; the default is "always", so tests and other callers behave as before. Every 10th round
  scans anyway, in case an event was missed.
- **Search:** the index refresh reads only ids and `updated_at`, and the text of changed notes.
- **Note lists:** one shared `useNotes` hook. An event naming notes re-reads just those notes; one
  without ids re-reads the whole list.
- **Events:** a change may carry `ids` (sync sends the notes it changed, up to 50). Note windows
  re-read only when their note is among them.

## Consequences

- An idle round now reads nothing from SQLite but its own state; typing costs one note read per
  save per list instead of all notes.
- A write that sends no change event reaches Drive up to 10 rounds (~5 min) later. Rust writes no
  tables outside migrations, so today that is only a safety net.
- Not tested by hand yet: typing in a note window while the Manager is open, and an idle round
  staying quiet in the real app.
