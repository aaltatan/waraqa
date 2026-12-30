---
title: Sync protocol
nav_order: 9
---

# Sync protocol (Google Drive)

How devices exchange notes through the user's Google Drive. Keep this file and CLAUDE.md §6 in
step; this file has the details. Why this design: [ADR 0005](decisions/0005-onedrive-storage.md)
(the design) and [ADR 0014](decisions/0014-google-drive.md) (why Google Drive).

## 1. The one rule: every file has exactly one writer

Each device only ever creates, changes or deletes **its own** files. Other devices just read
them. So two devices can never overwrite each other, and no locking or server is needed.

## 2. Sign-in

- Google OAuth, **authorization code flow with PKCE**. Windows uses a *Desktop app* client
  (Google requires its "client secret", which can't be secret in an installed app); Android an
  *Android* client. The IDs are read at build time from the git-ignored `src-tauri/.env` (setup: `docs/google-drive-setup.md`).
- Permissions: `drive.appdata` (plus `openid email` to show who is signed in), with
  `access_type=offline` so Google returns a refresh token. The app can see only its own hidden
  folder, never the user's other files.
- Windows: open the system browser, catch the reply on a `http://127.0.0.1:<port>` loopback
  redirect. Android: a custom-scheme redirect (`com.waraqa.app:/oauth2redirect`) caught by a deep
  link.
- The **Rust side owns sign-in**: it keeps the refresh token in OS secure storage (Windows
  Credential Manager, Android Keystore), refreshes access tokens and gives a short-lived access
  token to the TypeScript transport through a Tauri command. Tokens never go into SQLite, logs
  or Git.
- Signing out deletes the stored tokens; notes stay on the device, and the device remembers the
  account, so signing in again with it carries on where sync stopped. Signing in with a different
  account resets this device's sync state, so its notes upload to that account as new. Its
  settings and templates don't: the ones that account already has replace them (§6, First sync).

## 3. Files in the app folder

The app folder is Drive's hidden `appDataFolder`. Drive addresses files by id, so every file
sits directly in it and its **name is the whole path** below ("folders" are name prefixes).

```
devices/<device_id>.json          status: name, platform, last_seen_at, read vector
log/<device_id>/<seq>.json        one batch of changes this device made; seq is 10 digits
snapshots/<device_id>.json        everything this device knows, for new devices and cleanup
```

- `device_id` is a UUIDv7 made when the app is installed (reinstall = new device).
- `seq` counts up from `0000000001` per device and is never reused, so names sort in order.
- **Log batch**: `{ "device_id", "seq", "created_at", "changes": Envelope[] }`. Kept under
  3 MB so it fits a single multipart upload (Drive's limit is 5 MB). A file over 4 MB (a
  snapshot of many notes) goes up as a resumable upload instead: one request opens an upload
  session, one `PUT` sends the whole file.
- **Device status**: `{ "device_id", "name", "platform", "last_seen_at", "read": { "<other
  device_id>": <last seq applied> } }`. `name` is what the user typed in Settings (default
  "Windows" or "Android"); a rename is written at the next sync round. Settings lists every
  status file, so the user sees which devices sync and when each was last seen.
- **Snapshot**: `{ "device_id", "created_at", "seq", "read": {…}, "entities": Envelope[] }`:
  the latest envelope of every entity (tombstones included), the last own `seq` it includes, and
  the read vector it reflects.

Envelopes are exactly as in CLAUDE.md §5.1. Storage never reads payloads, so everything keeps
working once payloads are encrypted.

**Encryption (opt-in, ADR 0012):** once it's on, every payload except the `keyring` entity's is
hex `nonce || XChaCha20-Poly1305 ciphertext` with `encrypted: true`, bound to `id|type|deleted`.
The `keyring` entity (id `keyring`) carries the master key wrapped with the passphrase
(Argon2id). Pull applies keyring envelopes first, then decrypts the rest. A device without the
key is **locked**: it stops before pushing and asks for the passphrase. Turning encryption on or
unlocking re-queues every entity and writes a new snapshot, so the cloud copy becomes encrypted.
That waits for a round that is already running: two jobs at once would overwrite each other's
saved state, and the plain-text snapshot would stay for up to a day.
What stays visible to Google is listed in ADR 0012.

## 4. One listing per round

Each round lists the whole app folder once (Drive can't list by name prefix), at its start or right
after an early upload (§5): every
file's id, name and modified time. Everything else in the round works from that listing and
addresses files by id: which batches are new, which snapshot is newest, whether a status file
changed. A quiet round is therefore **one request**. The listing is kept up to date with the
round's own writes.

All requests share one connection that stays open (`drive.rs`), because opening one takes several
round trips, which on slow mobile internet cost more than the request itself. After a network error
the next request opens a new one ([ADR 0025](decisions/0025-lean-sync-rounds.md)).

The Google Drive transport makes that request small: only its first round lists the folder in
full (after asking Drive for a changes-feed page token). It keeps the listing in memory, and each
later round asks Drive's changes feed (`changes?pageToken=…`) only what was added, changed or
removed since. If Drive no longer accepts the token (HTTP 400 or 410), it lists in full again. Of two files with one name (an upload whose reply was lost), the newer one
counts, and clean-up deletes the other in a later round.

## 5. Push (send my changes)

1. Debounced 0.5 s after the last local change (and on "Sync now"). Local edits reach the
   outbox by comparing the tables with `sync_entities`. That full scan runs only when a change
   event arrived since the last one (or "Sync now", quitting, a failed round), plus every 10th
   round as a safety net, so an idle poll doesn't read every note
   ([ADR 0017](decisions/0017-local-caching.md)). Notes with the device-local `local_only` flag,
   and their reminders, are left out of that scan, so to the engine they're gone: one that had
   synced goes out as a tombstone, and clearing the flag sends it again
   ([ADR 0020](decisions/0020-local-only-notes.md)).
2. Take the outbox entries (one per entity, the newest version), in order, as batches under
   3 MB, each with the next `seq`.
3. Upload `log/<device_id>/<seq>.json`, never overwriting: a number in the round's listing is
   taken; for one that isn't, the transport still looks the name up on Drive first, since an
   earlier upload whose reply was lost may have landed after the listing (Drive allows duplicate
   names; the lookup is safe because only this device writes these names).

   The usual edit skips all that and takes **one request**. Once a round has gone through in this
   run of the app, the next one uploads before it lists. And if the upload before went through, the
   next name is certainly free, so it isn't looked up. For this the transport reserves file ids from
   Drive (100 at a time, at the end of a round) and creates each batch under one. Drive never
   makes a second file with an id (it answers 409), so a dropped upload is sent once more at once.
   If that fails too, the id stays with that name: the next round looks the name up and uses the same
   id again, and a 409 then means the earlier upload landed after all, which counts as a taken
   number. If Drive refuses an id, uploads go on without them until the app restarts.
4. On success: advance `next_seq`, then delete those outbox entries (only if they haven't
   changed meanwhile). On failure: keep them, show the error, retry with backoff. Every request
   gives up after 60 s without an answer (30 s for the token endpoint), so a stalled connection
   can't stall sync. A download gets another 60 s each time data arrives, and an upload gets extra
   time for its size (enough at 200 kbit/s), so a snapshot of many megabytes also gets through on
   slow internet. No network at all, for Drive or the token endpoint, shows as "Can't reach Google
   Drive", with the details in the log only.
   If an upload landed but its reply was lost, the next push finds that `seq` taken and sends
   its batch under the next number instead. The batch there may hold fewer changes than the
   outbox does now, so it never counts as sent; changes it repeats merge harmlessly.
5. Then pull immediately.

A push can't be "rejected": conflicts are found and merged when pulling (§7).

## 6. Pull (get other devices' changes)

1. Every `syncEvery` seconds (device setting, default 10; Android schedules nothing while hidden, but runs a round about every 15 minutes with the app closed ([ADR 0027](decisions/0027-android-background-sync.md));
   every 3 s for 2 minutes after an edit here or on another device, unless the setting is over a
   minute) while the app is open or visible, on window focus (the manager, or a note window,
   which asks the manager with a `sync:focus` event; skipped if the last round was under 10 s
   ago), on Android resume, when the network comes back, on "Sync now" and after each push. A round also runs when Android
   sends the app to the background, and before the desktop app quits (waiting at most 5 s). Back off exponentially (3 s, 6 s, 12 s, … to 5 min) while offline or on HTTP 429
   (always honor `Retry-After`).
2. Find the other devices' `log/<other>/` names in the round's listing (§4). (No change feed is
   needed: batch numbers say what's new, see [ADR 0007](decisions/0007-onedrive-sync-implementation.md).)
3. For each other device, download the batches after `read[other]`, up to 6 at a time, until one is
   missing. If the first one it needs is gone (cleaned up while this device
   was away), it first applies `snapshots/<other>.json` and carries on after that snapshot's `seq`.
   Batches are applied **per device in `seq` order**. A batch, snapshot or envelope that doesn't
   parse (damaged, or an entity type from a newer app version) is skipped and logged, never
   retried, so one bad file can't stop every later pull. The same goes for a
   payload this device's key can't open. That happens when two devices turned encryption on
   separately, each with its own key: one key wins, and the device whose key lost sends all its
   notes again once it is unlocked, so nothing stays missing.
4. Apply the downloaded changes, then save the new `read` vector. Applying is idempotent, so a
   crash halfway only means some work is redone. Right before merging, local edits saved since
   the round started are recorded, so the merge sees them. A note body saved in the moment
   between that and writing the merged note is kept too: as the note's body if the incoming
   version didn't change the body, otherwise as a conflict copy. An open editor doesn't swap in
   an incoming body while it has focus; it shows it on blur, or keeps it as a conflict copy if
   the user's next save replaces it. The change event lists the notes another device *created*
   (no entry here before, and not in this device's first round). On Windows those open as note
   windows if they're in the group shown; others wait until they're moved into it or their group is
   shown. More than 50 created at once (an import) open nothing. Both platforms notify about the notes in the event
   unless the user is looking at the app (`features/sync/notify.ts`).
5. Rewrite own `devices/<device_id>.json` if `last_seen_at` is older than an hour, on the first round
   after the app starts, and after a rename. Not after every pull: the others use `read` only for
   their daily clean-up, where an older value just keeps batches a little longer.

### First sync of a new device

Download the newest `snapshots/*.json`, merge all its entities, set `read` to its read vector,
then pull logs as usual. With no snapshot yet, read every log from `seq` 1. A snapshot with
payloads this device's key can't open doesn't count: the next newest one is tried, then the logs.

The new device's own **settings** wait until that first pull is done. They hold every default, and
stamped as new they would replace the account's settings and templates on every device. So the
account's settings win; only if it has none do this device's become the account's. For the same
reason a changed setting is saved alone, not together with all the others (`savePrefs`), which also
keeps settings a newer app version added. If the device's own
`log/<device_id>/` folder or snapshot already exists (its sync state was reset), its next batch
number goes past them, so it never reuses a number other devices have already read.

## 7. Merging (no server to decide)

Merging is a pure function in `sync/merge.ts`. It must give **the same result on every device,
in any order** changes arrive, applied once or many times.

- **Scalar fields** (title, color, font, group, pinned, locked, paper, sortOrder, archivedAt, trashedAt, reminder fields…):
  each has a clock in `payload.clocks[field]`; the higher HLC wins.
- **Sets** (a note's tags): stored as one field per tag, `"tag:<tagId>": true`, each with its
  own clock `clocks["tag:<tagId>"]`. Removing a tag drops the field but keeps (bumps) its clock,
  so per-tag last-writer-wins merges tags added and removed on different devices one by one.
  Tags themselves are `tag` entities (`name`, `color`, `createdAt`, `updatedAt`).
- **Body (`content`)**: each edit records `clocks.content` (when it was written),
  `contentBase` (the `clocks.content` of the body it was edited from) and `contentBases` (that
  one plus the clocks of the 9 bodies before it, newest first). For a local body L and an
  incoming body R:
  - `L.clocks.content` is R's `contentBase` or in R's `contentBases` → R was edited from L (maybe
    a few edits later): take R.
  - the reverse → L is already newer: keep L.
  - same clock → nothing to do.
  - the same text on both sides → no conflict, just the higher clock (two devices joining a new
    account with the same notes have no shared history).
  The list matters when a device edits a body twice while another device, still on the first
  body, changes only the color: one step of history would call that a conflict.
  `contentBases` is missing from older app versions; they compare `contentBase` only.
  - otherwise they're concurrent: keep the one with the higher `clocks.content`, save the other
    to `local_revisions` and set the non-synced `hasConflict` flag so the UI shows "Another
    version was edited on <device> — view / restore". Both devices reach the same winner. The
    device name comes from the device part of the kept copy's clock, matched against the status
    files; the syncing window saves that name map locally so note windows can show it. Settling
    the conflict either way deletes the copies kept aside.
- **Tombstones**: `deleted` is a scalar with its own clock, so a later restore beats an earlier
  delete and vice versa. A tombstone keeps the note's last values. A note with the device-local
  `local_only` flag, and its reminders, are never deleted by an incoming tombstone.
- **An edit after a permanent delete wins**: if a merged note is deleted but any of its other
  clocks is newer than `clocks.deleted` (another device edited it after the delete, not having
  seen it yet), the device brings it back as a new local change (`deleted: false` with a fresh
  clock) and uploads that. It's a new change rather than a merge rule, so devices on an older
  app version, whose merge still says "deleted", take it too. The note comes back where it was
  (usually the trash).
- After merging an entity that has a pending outbox entry, the outbox entry is rewritten with
  the merged envelope and a new HLC.

## 8. Clean-up (done by the devices, no scheduled job)

- A device is **active** if its `last_seen_at` is under 90 days old.
- About once a day each device writes its own snapshot.
- A device may delete **its own** log batch once every active device's `read` for it is at or
  past that `seq`, and its newest snapshot covers it. Its newest batch always stays, so a device
  that fell behind can see that batches are missing.
- A snapshot leaves out a tombstone once it is older than 90 days **and** older than every log
  batch still in the folder. Every active device has seen it by then, and no batch remains that
  could hand a new device the live entity. Devices keep their own tombstones locally, so the
  first rule (an edit after a delete brings the note back) still works on them. A device that
  was away longer than 90 days may keep a note the others deleted, on its own screen only,
  until it is deleted there too; editing it brings it back everywhere, like any edit after a
  delete.
- A device that comes back after more than 90 days catches up from the other devices' snapshots
  (step 3 of the pull) and then
  pushes whatever its outbox still holds, so its offline edits are not lost.
- **If the app folder is deleted** (Drive → Settings → Manage apps → Delete hidden app data), a
  device notices at its next round that its own `devices/<device_id>.json` is gone although it
  wrote one before. It then queues every entity again, uploads them under its next batch number
  (numbers are never reused, since other devices may still have read the old ones) and writes a
  new snapshot. Each device does this, so the folder fills up again from their local copies.
- Version history doesn't depend on old log batches: each device keeps its own copies of
  earlier note bodies (ADR 0011), so logs are cleaned up exactly as above.

## 9. Clock skew

The HLC (CLAUDE.md §6.3) keeps ordering correct when device clocks differ. Drive API responses carry
a `Date` header; if it differs from the device clock by more than 2 minutes, show a warning, and
new stamps use Google's time instead of the device's. Otherwise a device whose clock is far
ahead would win every merge until real time caught up. Stamps are never capped when they
arrive: a device that already stored a far-future stamp must keep stamping above it, or its
later changes would lose to its own older ones.

## 10. Other storage providers

The engine depends on a `Transport` interface (`sync/transport/transport.ts`: list the whole
folder with ids and modified times, read a file by id, create a new file, overwrite own file,
delete own file by id). Google Drive
(`gdrive.ts`) is the implementation. OneDrive was the first one and can come back from Git
history as a second provider. One device syncs with one provider at a time.
