# 0014 — Google Drive instead of OneDrive

Status: **accepted** · 2026-12-04 · supersedes [0005](0005-onedrive-storage.md) (and the
OneDrive parts of [0007](0007-onedrive-sync-implementation.md))

## Context

Sync was built on OneDrive (phase 2) but never run against a real account: it needs a Microsoft
Entra app registration, which may first need an Azure account. The owner preferred registering
with Google, which is free and simple, and chose to replace OneDrive rather than offer both.

## Decision

- **Storage:** Google Drive's **`appDataFolder`**, a hidden folder only Waraqa can see, with the
  `drive.appdata` scope (non-sensitive, so no Google review). The sync protocol is unchanged:
  the same files, one writer per file, the same engine and encryption.
- **Files by name:** Drive addresses files by id, not by path, and allows two files with the same
  name. Every file therefore sits directly in `appDataFolder` and its name is the full relative
  path (`log/<device>/<seq>.json`); "folders" are just name prefixes
  (`sync/transport/gdrive.ts`). "Create, never overwrite" checks for the name before uploading;
  that's safe because only the owning device writes a name. A delete removes every copy, in case
  a timed-out upload landed twice.
- **Sign-in:** authorization code + PKCE, like before. Windows uses a Google *Desktop app*
  client with a `http://127.0.0.1:<port>` loopback redirect. Google requires that client's
  "client secret" in the token request, and documents that it can't be secret in an installed
  app. It and the client IDs are read at build time from a git-ignored `src-tauri/.env`, so
  GitHub's secret scanning has nothing to flag and the secret can be changed without a commit. Android uses a Google *Android* client
  with the custom-scheme redirect `com.waraqa.app:/oauth2redirect` (deep link), which has to be
  switched on in the client's advanced settings. Google prefers its native Android sign-in
  library, but that needs a Kotlin plugin and Google Play services. The browser redirect reuses
  the existing deep-link code. `access_type=offline` + `prompt=consent` makes Google return a
  refresh token. The refresh token stays in OS secure storage (service `Waraqa Google`).
- **Removed:** the OneDrive transport, the Microsoft endpoints and the Graph permissions. They
  stay in Git history; the `Transport` interface stays, so OneDrive could come back as a second
  provider.

## Consequences

- The app must be **published** on Google's side (status *In production*). While it's in
  *Testing*, refresh tokens expire after 7 days. Publishing needs a public home page and privacy
  policy URL on the Branding page. Published on 2026-12-15 with the GitHub Pages site as home page
  and `docs/privacy.md` as the privacy policy.
- Listing a "folder" lists the whole app folder and filters by prefix (a `shortcut:` in
  `gdrive.ts`). That's fine while clean-up keeps the folder to a few hundred files. (Since
  [ADR 0016](0016-sync-hardening.md): once per sync round, and files are then used by id.)
- Users can't browse the synced files (`appDataFolder` is hidden). They can delete them in Drive
  → Settings → Manage apps.
- If Google ever turns off custom-scheme redirects for Android completely, the phone needs the
  native Google sign-in library instead.
