# Sync protocol (OneDrive)

How devices exchange notes through the user's OneDrive. Keep this file and CLAUDE.md §6 in
step; this file has the details. Why this design: [ADR 0005](decisions/0005-onedrive-storage.md).

## 1. The one rule: every file has exactly one writer

Each device only ever creates, changes or deletes **its own** files. Other devices just read
them. So two devices can never overwrite each other, and no locking or server is needed.

## 2. Sign-in

- Microsoft identity platform, **authorization code flow with PKCE**, as a *public client*
  (no client secret; the client ID isn't secret and can live in the app's config).
- Permissions: `Files.ReadWrite.AppFolder offline_access` (plus `openid profile` to show who is
  signed in). Personal and work/school accounts both work (`common` authority). The app can see only its own folder,
  never the user's other files.
- Windows: open the system browser, catch the reply on a `http://localhost:<port>` loopback
  redirect. Android: a custom-scheme redirect (`waraqa://auth`) caught by a deep link.
- The **Rust side owns sign-in**: it keeps the refresh token in OS secure storage (Windows
  Credential Manager, Android Keystore), refreshes access tokens and gives a short-lived access
  token to the TypeScript transport through a Tauri command. Tokens never go into SQLite, logs
  or Git.
- Signing out deletes the stored tokens; notes stay on the device. Signing in with a different
  account resets this device's sync state, so its notes upload to that account as new.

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
What stays visible to OneDrive is listed in ADR 0012.

## 4. Push (send my changes)

1. Debounced 1.5 s after the last local change (and on "Sync now").
2. Take the outbox entries (one per entity, the newest version), in order, as batches under
   3 MB, each with the next `seq`.
3. Upload `log/<device_id>/<seq>.json` with `@microsoft.graph.conflictBehavior=fail` (a name
   clash means a bug, never overwrite).
4. On success: advance `next_seq`, then delete those outbox entries (only if they haven't
   changed meanwhile). On failure: keep them, show the error, retry with backoff. If the upload
   might have landed (timeout), re-uploading the same `seq` fails harmlessly with a clash, which
   counts as sent.
5. Then pull immediately.

A push can't be "rejected": conflicts are found and merged when pulling (§6).

## 5. Pull (get other devices' changes)

1. Every 30 s while the app is open or visible, on window focus, on Android resume, on
   "Sync now" and after each push. Back off exponentially to 5 min while offline or on HTTP 429
   (always honor `Retry-After`).
2. List `log/` to find the other devices' folders. (Graph `delta` isn't used: on work/school
   OneDrive it only works on the drive root, see [ADR 0007](decisions/0007-onedrive-sync-implementation.md).)
3. For each other device, download `log/<other>/<read[other] + 1>.json`, then the next, until a
   file isn't there. Batches are applied **per device in `seq` order**.
4. Apply the downloaded changes, then save the new `read` vector. Applying is idempotent, so a
   crash halfway only means some work is redone.
5. After a pull, rewrite own `devices/<device_id>.json` if `read` changed or `last_seen_at` is
   older than an hour.

### First sync of a new device

Download the newest `snapshots/*.json`, merge all its entities, set `read` to its read vector,
then pull logs as usual. With no snapshot yet, read every log from `seq` 1.

## 6. Merging (no server to decide)

Merging is a pure function in `sync/merge.ts`. It must give **the same result on every device,
in any order** changes arrive, applied once or many times.

- **Scalar fields** (title, color, font, group, pinned, archivedAt, trashedAt, reminder fields…):
  each has a clock in `payload.clocks[field]`; the higher HLC wins.
- **Sets** (a note's tags): stored as one field per tag, `"tag:<tagId>": true`, each with its
  own clock `clocks["tag:<tagId>"]`. Removing a tag drops the field but keeps (bumps) its clock,
  so per-tag last-writer-wins merges tags added and removed on different devices one by one.
  Tags themselves are `tag` entities (`name`, `color`, `createdAt`, `updatedAt`).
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
- Tombstones are kept in snapshots for now. (Later: drop those older than 90 days that every
  active device has read past.)
- A device that comes back after more than 90 days restarts from a snapshot (§5) and then
  pushes whatever its outbox still holds, so its offline edits are not lost.
- Version history doesn't depend on old log batches: each device keeps its own copies of
  earlier note bodies (ADR 0011), so logs are cleaned up exactly as above.

## 8. Clock skew

The HLC (CLAUDE.md §6.3) keeps ordering correct when device clocks differ. Graph responses carry
a `Date` header; if it differs from the device clock by more than 2 minutes, show a warning.

## 9. Adding Google Drive later

The engine depends on a `Transport` interface (`sync/transport/transport.ts`: list a folder,
read a file, create a new file, overwrite own file, delete own file). OneDrive is the first implementation; Google Drive's
`appDataFolder` maps onto the same operations. One device syncs with
one provider at a time.
