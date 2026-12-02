# Sync protocol (OneDrive)

How devices exchange notes through the user's OneDrive. Keep this file and CLAUDE.md §6 in
step; this file has the details. Why this design: [ADR 0005](decisions/0005-onedrive-storage.md).

## 1. The one rule: every file has exactly one writer

Each device only ever creates, changes or deletes **its own** files. Other devices just read
them. So two devices can never overwrite each other, and no locking or server is needed.

## 2. Sign-in

- Microsoft identity platform, **authorization code flow with PKCE**, as a *public client*
  (no client secret; the client ID isn't secret and can live in the app's config).
- Permissions: `Files.ReadWrite.AppFolder offline_access`. The app can see only its own folder,
  never the user's other files.
- Windows: open the system browser, catch the reply on a `http://localhost:<port>` loopback
  redirect. Android: a custom-scheme redirect (`waraqa://auth`) caught by a deep link.
- The **Rust side owns sign-in**: it keeps the refresh token in OS secure storage (Windows
  Credential Manager, Android Keystore), refreshes access tokens and gives a short-lived access
  token to the TypeScript transport through a Tauri command. Tokens never go into SQLite, logs
  or Git.
- Signing out deletes the stored tokens. Signing in with a different account on a device that
  has notes asks first (merge them into that account, or start empty).

## 3. Files in the app folder

The app folder is `/me/drive/special/approot`, which shows up as `Apps/Waraqa` in OneDrive.

```
devices/<device_id>.json          status: name, platform, last_seen_at, read vector
log/<device_id>/<seq>.json        one batch of changes this device made; seq is 10 digits
snapshots/<device_id>.json        everything this device knows, for new devices and cleanup
```

- `device_id` is a UUIDv7 made when the app is installed (reinstall = new device).
- `seq` counts up from `0000000001` per device and is never reused, so names sort in order.
- **Log batch**: `{ "device_id", "seq", "created_at", "changes": Envelope[] }`. Kept under
  3 MB so it fits a single simple upload (Graph's limit is 4 MB).
- **Device status**: `{ "device_id", "name", "platform", "last_seen_at", "read": { "<other
  device_id>": <last seq applied> } }`.
- **Snapshot**: `{ "device_id", "created_at", "read": {…}, "entities": Envelope[] }`: the
  latest envelope of every entity (tombstones included), plus the read vector it reflects.

Envelopes are exactly as in CLAUDE.md §5.1. Storage never reads payloads, so everything keeps
working once payloads are encrypted (phase 7).

## 4. Push (send my changes)

1. Debounced 1.5 s after the last local change (and on "Sync now").
2. Take the outbox entries, in order, as one batch with the next `seq`.
3. Upload `log/<device_id>/<seq>.json` with `@microsoft.graph.conflictBehavior=fail` (a name
   clash means a bug, never overwrite).
4. On success: delete those outbox entries and advance `next_seq` in one SQLite transaction.
   On failure: keep them, record `last_error`, retry with backoff. If the upload might have
   landed (timeout), re-uploading the same `seq` fails harmlessly with a clash; then check the
   file exists and treat it as sent.
5. Then pull immediately.

A push can't be "rejected": conflicts are found and merged when pulling (§6).

## 5. Pull (get other devices' changes)

1. Every 30 s while the app is open or visible, on window focus, on Android resume, on
   "Sync now" and after each push. Back off exponentially to 5 min while offline or on HTTP 429
   (always honor `Retry-After`).
2. Call `GET /me/drive/special/approot/delta` with the saved `delta_link` (first time: no
   token). It lists every file created, changed or deleted since last time.
3. Ignore own files. For each new `log/<other>/<seq>.json` with `seq` greater than
   `read[other]`, download it. Apply batches **per device in `seq` order**; if one is missing
   (gap), stop for that device and try again next round.
4. Apply all downloaded changes in **one SQLite transaction**, then save the new `read` vector
   and `delta_link`. Applying is idempotent, so a crash halfway only means some work is redone.
5. If Graph says the delta token expired (HTTP 410), start delta again from scratch; the `read`
   vector prevents applying anything twice.
6. After a pull, rewrite own `devices/<device_id>.json` if `read` changed or `last_seen_at` is
   older than an hour.

### First sync of a new device

Download the newest `snapshots/*.json`, merge all its entities, set `read` to its read vector,
then pull logs as usual. With no snapshot yet, read every log from `seq` 1.

## 6. Merging (no server to decide)

Merging is a pure function in `sync/merge.ts`. It must give **the same result on every device,
in any order** changes arrive, applied once or many times.

- **Scalar fields** (title, color, font, group, pinned, archivedAt, trashedAt, reminder fields…):
  each has a clock in `payload.clocks[field]`; the higher HLC wins.
- **Sets** (`tagIds`): add-wins union using the per-element clocks in `clocks`.
- **Body (`content`)**: each edit records `clocks.content` (when it was written) and
  `contentBase` (the `clocks.content` of the body it was edited from). For a local body L and an
  incoming body R:
  - `R.contentBase == L.clocks.content` → R is a follow-up of L: take R.
  - `L.contentBase == R.clocks.content` → L is already newer: keep L.
  - same clock → nothing to do.
  - otherwise they're concurrent: keep the one with the higher `clocks.content`, save the other
    to `local_revisions` and set the non-synced `hasConflict` flag so the UI shows "Another
    version was edited on <device> — view / restore". Both devices reach the same winner.
- **Tombstones**: `deleted` is a scalar with its own clock, so a later restore beats an earlier
  delete and vice versa.
- After merging an entity that has a pending outbox entry, the outbox entry is rewritten with
  the merged envelope and a new HLC.

## 7. Clean-up (done by the devices, no scheduled job)

- A device is **active** if its `last_seen_at` is under 90 days old.
- About once a day each device writes its own snapshot.
- A device may delete **its own** log batch once every active device's `read` for it is at or
  past that `seq`, and its newest snapshot covers it.
- Tombstones older than 90 days that every active device has read past are dropped from the
  next snapshot.
- A device that comes back after more than 90 days restarts from a snapshot (§5) and then
  pushes whatever its outbox still holds, so its offline edits are not lost.

## 8. Clock skew

The HLC (CLAUDE.md §6.3) keeps ordering correct when device clocks differ. Graph responses carry
a `Date` header; if it differs from the device clock by more than 2 minutes, show a warning.

## 9. Adding Google Drive later

The engine depends on a `Transport` interface (list changes since a token, read a file, write a
new file, delete own file). OneDrive is the first implementation; Google Drive's
`appDataFolder` with `changes.list` maps onto the same four operations. One device syncs with
one provider at a time.
