# 0005 — Sync through each user's OneDrive instead of a Django server

Status: **superseded by [0014](0014-google-drive.md)** (storage moved to Google Drive; the sync design stays) · was: **accepted** · 2026-12-02 · replaces the server parts of CLAUDE.md §2, §5.3, §6 as first
written

## Context

The first plan synced devices through a Django server on PythonAnywhere. That means hosting to
pay for or renew every few months, a MySQL database, device tokens, QR pairing and an extra
codebase (Python) to maintain, all for one person's notes. The design already does all merging
on the device (so it keeps working with end-to-end encryption), so the server only stored and
handed out changes. A cloud drive the user already has can do that job.

Options looked at:

- **OneDrive app folder** (Microsoft Graph, permission `Files.ReadWrite.AppFolder`). Refresh
  tokens last about 90 days and renew on use. A "delta" call lists everything that changed
  since last time.
- **Google Drive app data folder** (`drive.appdata`). Works the same way, but while a Google
  app is in "testing" mode its sign-ins expire every 7 days, so it would have to be published
  first.
- **Writing into the local OneDrive folder** and letting the OneDrive app sync it. No API work
  on Windows, but Android has no synced folder, so the API is needed anyway. Rejected.

## Decision

Each user signs in with their own Microsoft account, and the app syncs through its OneDrive app
folder (`Apps/Waraqa`). There is no server. Every device writes **only its own files** (a
numbered change log, a status file, a snapshot), so two devices never write the same file and
no locking is needed. Devices read each other's logs and merge with the existing field-level
rules. The sync engine talks to storage through a `Transport` interface, so Google Drive can be
added later as a second implementation. Full details: [sync-protocol.md](../sync-protocol.md).

## Consequences

- Easier: nothing to host, renew or back up; no Python code; every user's notes sit in their
  own storage, so more than one user works for free; adding a phone is "sign in with the same
  account" instead of QR pairing.
- Harder: sign-in (OAuth with PKCE, a browser round trip, a deep link on Android) is now the
  hardest part. It needs an app registration in Microsoft Entra (free, one-time) and secure
  storage for the refresh token. New Tauri plugins (opener, deep-link, maybe a keyring crate)
  get confirmed with the owner in phase 2.
- Without a server, nothing decides which write "came first". Merging must give the same result
  on every device whatever order changes arrive in. Note bodies carry a `contentBase` clock so
  devices can tell a follow-up edit from a concurrent one.
- Old log files and tombstones are cleaned up by the devices themselves (each deletes only its
  own files) once every active device has read past them. There's no scheduled job.
- Sync is a little slower (several HTTPS calls per round instead of one) and subject to
  Microsoft's rate limits. Notes polled every 30 s are well within them.
- The app folder is visible in the user's OneDrive as `Apps/Waraqa`. Deleting it by hand
  deletes the cloud copy (devices still have theirs and re-upload).
- Revoking a lost device isn't per device: the user removes the app's access in their Microsoft
  account (all devices then sign in again) or changes their password.
- Version history (phase 6) comes from the log files and local copies instead of a server table.
- To verify in the phase 2 spike: delta works on the app folder for personal accounts, sign-in
  works through a loopback redirect on Windows, and whether work/school accounts (OneDrive for
  Business) are needed.
