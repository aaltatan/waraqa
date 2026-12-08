# 0016 — Sync hardening: no lost edits, one listing per round, fewer false conflicts

Status: **accepted** · 2026-12-06

## Context

A read of the Google Drive sync (ADRs 0007, 0014) found rare ways to lose or overwrite edits, a
chatty transport, and a conflict rule that cried wolf:

- A log batch whose upload landed but whose reply was lost made the next push mark changes as
  sent that the landed batch never held.
- A note saved while a round was running (seconds on the network) was overwritten by the merged
  version; an open editor swapped in an incoming body under the caret.
- One damaged batch, or an entity type from a newer app version, stopped every later pull.
- A note deleted forever on one device stayed deleted even when another device edited it later.
- Deleting the app folder in Drive went unnoticed: notes not edited again never came back.
- No request had a timeout; a device clock far ahead won every merge.
- Every file access listed the whole app folder; an idle round cost 1 + (other devices) listings.
- A body edited twice while another device only recolored the note was flagged as a conflict.

The owner chose: fix all three areas in that order; one listing per round (at first without Drive's
Changes API; it was added later to make that listing cheap, see Decision); fix false conflicts only (no three-way text merge, no new dependency).

## Decision

- **Never lose data.** A taken batch number moves the push to the next number instead of counting
  as sent. Local edits are recorded again right before merging, writing a merged note keeps a body
  saved in the last moment (as the body, or as a conflict copy), and a focused editor holds an
  incoming body until blur. Damaged or unknown items are skipped and logged. A note deleted but
  edited later comes back as a new local change with a fresh clock (not a merge rule, so devices
  on older versions take it too). A device whose own status file vanished queues everything
  again. Requests time out (60 s; 30 s for the token). Stamps use Google's time once the device is
  more than 2 minutes off; incoming stamps are never capped.
- **One listing per round.** The `Transport` lists the whole folder once (ids, modified times) and
  reads, replaces and deletes by id. Later amended: the Google Drive transport lists in full only
  on its first round and then keeps the listing in memory, updated from Drive's changes feed (one
  small request when nothing changed; a full listing again if Drive drops the page token). The
  engine still sees one whole listing per round. Creating a file still asks Drive for the name first, since a
  lost reply's upload may land after the listing. A new device downloads only the newest snapshot;
  status files are read again only when they changed. Rounds also run on window focus, when
  Android leaves the app, before quitting, and when the network comes back.
- **Fewer false conflicts.** A note body carries `contentBases`, the clocks of its last 10 bodies;
  a body edited from any of them is a follow-up. The field is optional, so older versions ignore it.
  The conflict banner says which device and when; settling it deletes the copies kept aside.
  Snapshots leave out tombstones over 90 days old once no log batch older than them remains.

## Consequences

- An idle round is one request. A push still costs a name lookup per batch.
- Emptying the trash on one device while another edits one of those notes offline brings that note
  back (into the trash): an edit after a delete wins.
- A device away over 90 days may keep, on its own screen, a note the others deleted, until it is
  deleted there too.
- Not unit-tested, tested by hand: the editor holding a body while focused, the focus/background/
  quit triggers, using Google's time for stamps, and the status line timing.
- Concurrent edits of one body still keep one and set the other aside; merging the text itself
  would need a diff library and is left out.
