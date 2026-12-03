# 0007 — How OneDrive sync (phase 2) is built

Status: **accepted** · 2026-12-03 (live sign-in still to be checked once the app is registered)

## Context

Phase 2 builds the protocol from [ADR 0005](0005-onedrive-storage.md) and
[sync-protocol.md](../sync-protocol.md). Building it raised a few questions the spec left open,
and one place where the spec doesn't fit work/school accounts.

## Decision

- **No Graph `delta`.** On work/school OneDrive, delta only works on the drive root, not on the
  app folder. Instead a pull lists `log/` (one folder per device) and, for each other device,
  reads `log/<id>/<read[id] + 1>.json`, the next one, and so on until a file isn't there. Seq
  numbers have no gaps, so this finds every new batch. It costs one extra request per device per
  round, which is fine for a handful of devices. No `delta_link` is stored.
- **Accounts:** personal and work/school (`common` authority), as the owner chose.
- **Sign-in split:** the page makes the PKCE verifier, challenge and `state` with WebCrypto;
  Rust (`auth.rs`) opens the browser, catches the reply on `127.0.0.1:<random port>`
  (registered as `http://localhost`), redeems the code and refreshes tokens. The refresh token
  is in Windows Credential Manager through `keyring-core` + `windows-native-keyring-store` (the
  maintained successors of the `keyring` crate). Credential Manager holds at most 2560 bytes per
  secret, so the token is split into 2000-byte pieces `refresh_token.0`, `.1`, …
- **Finding local changes by comparison.** Instead of hooking every write, each sync round
  compares the tables (`notes`, `groups`, `reminders`, synced settings) with the last synced copy
  of each entity (`sync_entities`). Whatever differs gets a new clock and goes to the outbox. A
  row that's gone becomes a tombstone. This keeps phase 1 code untouched and can't miss a write.
- **No transactions.** The SQL plugin can't hold a transaction across calls, so writes are
  ordered so a crash at any point only makes the next round redo work, never lose it (outbox
  before entity copy when recording; tables before entity copy when applying).
- **Switching accounts** resets this device's sync state (no question asked): its notes then
  upload to the new account's OneDrive as if new.
- **Device name** is just "Windows" for now.

## Consequences

- Smaller than spec: the outbox has no `attempts`/`last_error` columns (a failed round keeps the
  outbox and shows the error in the status line); tombstones are never pruned from snapshots yet;
  tags (sets) wait for phase 5.
- After "Use this version" on a conflict the replaced body is only in the OneDrive log, not in
  `local_revisions`; phase 6 (history) can bring it back.
- Live behaviour against Graph (path-based upload creating folders, downloads redirecting to
  `*.1drv.com` / `*.sharepoint.com`, work-account admin consent) is untested until the Entra
  registration exists ([onedrive-setup.md](../google-drive-setup.md)).
