# CLAUDE.md — Waraqa (ورقة): synced sticky notes

> Working name `waraqa`, easy to rename (search & replace `waraqa`).
> Goal: a **Simple Sticky Notes**–style desktop app for **Windows** with notes floating on the
> desktop, plus an **Android** app. Notes sync through each user's own **Google Drive** (no
> server of ours). Each user signs in with their Google account and has several devices.

---

## 1. Product summary

- **Windows desktop:** every visible note is its own frameless, optionally transparent,
  optionally always-on-top window on the desktop. A main "Notes Manager" window plus a tray icon
  controls everything.
- **Android:** a regular single-window notes app (colored card grid + full-screen editor). Phones
  don't have floating desktop notes.
- **Sync rule (core invariant):** the **note** syncs (content, title, color, font, group, tags,
  reminders, flags). **Where a note sits on a given device stays on that device** (position, size,
  shown/hidden, rolled-up, opacity, always-on-top, z-order). Device-local window state never goes
  to cloud storage.
- **Offline first:** every device works fully offline. Sync happens in the background when
  Google Drive is reachable.
- **Arabic first-class:** correct RTL/mixed-direction text in notes and an Arabic/English UI.

## 2. Tech stack (decided, don't change without asking)

| Layer | Choice |
|---|---|
| Client shell | **Tauri 2** (Rust), targets: Windows + Android |
| Client UI | **React + TypeScript (strict) + Vite + Tailwind CSS** |
| Editor | **TipTap** (ProseMirror): StarterKit, TaskList/TaskItem, Underline, TextStyle, Color, Highlight, FontFamily, Link, Placeholder, Table (TableKit), CodeBlockLowlight + `lowlight` (code syntax colors) |
| Client storage | **SQLite** via `tauri-plugin-sql` (migrations defined in Rust), FTS5 for search |
| Client state | Zustand (UI state) + repository layer over SQLite (source of truth) |
| Validation | **Zod** schemas for every synced payload |
| Encryption | Rust crates `chacha20poly1305` (XChaCha20-Poly1305) and `argon2` (Argon2id), see [ADR 0012](docs/decisions/0012-e2ee.md) |
| HTTP | Drive requests go out from Rust (`drive.rs`, so no CORS problems) over one `reqwest` client that keeps its connection open, [ADR 0025](docs/decisions/0025-lean-sync-rounds.md). `reqwest` comes with the `tauri-plugin-http` crate (the plugin itself isn't used); `tokio` for time limits |
| Tauri plugins | sql, notification, global-shortcut, autostart, single-instance, dialog + fs (backup files), clipboard-manager (desktop, read text only: quick capture), window-state **not used** (own geometry table), os, log |
| Cloud storage | **Google Drive `appDataFolder`** via the Drive v3 REST API (`drive.appdata`), see §6 and [ADR 0014](docs/decisions/0014-google-drive.md) (replaced OneDrive). No server of our own. Other providers would go behind the same `Transport` interface |
| Sign-in | Google OAuth, auth code + **PKCE** (Windows: Desktop-app client, whose non-secret client secret ships in the app; Android: Android client with a custom-scheme redirect). Rust owns tokens; refresh token in OS secure storage (debug builds use their own "… (dev)" entries, so dev runs never sync to the real account). Uses `tauri-plugin-opener`, `keyring-core` + `windows-native-keyring-store` (Credential Manager) and, on Android, `tauri-plugin-deep-link` (`com.waraqa.app:/oauth2redirect`) + `android-native-keyring-store` (Keystore) |
| Database outside Tauri | `sqlx` (Android's background sync, `background.rs`), always the version `tauri-plugin-sql` uses |
| Windows APIs | `windows` crate (Windows only, the version Tauri uses): the taskbar jump list (`jumplist.rs`) and spelling suggestions (`spelling.rs`) |
| JS tooling | pnpm, ESLint, Prettier, Vitest |

## 3. Repository layout

```
waraqa/
├── CLAUDE.md
├── bucket/waraqa.json        # Scoop manifest, updated by .github/workflows/scoop.yml on each release
├── docs/                     # also the GitHub Pages site (_config.yml, index.md = home page)
│   ├── guide/                # the site's menu: illustrated how-to pages for users (no dev content)
│   ├── assets/screenshots/   # images used by guide/ and index.md
│   ├── user-guide.md         # "Full reference": every feature on one page (Windows + Android)
│   ├── decisions/            # ADRs: one short markdown file per significant decision
│   ├── sync-protocol.md      # full sync details; keep in sync with §6 when the protocol changes
│   ├── google-drive-setup.md # register the app with Google (OAuth clients), sign in
│   ├── stack-primer.md       # what each technology is, glossary (for a non-expert owner)
│   ├── developer-setup.md    # one-time Windows toolchain setup
│   ├── install-desktop.md    # build + install the Windows app
│   ├── install-android.md    # Android toolchain, signing key, build + sideload the APK
│   └── development-workflow.md  # routine, checks, best practices in plain words
├── apps/client/
│   ├── src/
│   │   ├── app/              # entry points: manager window, note window, settings, mobile shell
│   │   ├── editor/           # TipTap setup, extensions, toolbar, RTL handling
│   │   ├── features/
│   │   │   ├── notes/        # note model, repository, UI
│   │   │   ├── groups/       # notebooks/groups
│   │   │   ├── tags/
│   │   │   ├── reminders/
│   │   │   ├── search/
│   │   │   ├── trash-archive/
│   │   │   ├── history/      # version history
│   │   │   ├── desktop/      # note windows, geometry, tray/hotkey bridges (desktop only)
│   │   │   └── settings/
│   │   ├── sync/             # PURE TS sync engine (no Tauri imports; injected adapters)
│   │   │   └── transport/    # Transport interface + gdrive.ts (Drive API calls)
│   │   ├── crypto/           # E2EE (phase 7), behind an interface from day one
│   │   ├── db/               # SQL migrations mirror, repositories, Arabic normalization
│   │   ├── i18n/             # ar / en, RTL layout
│   │   └── lib/              # hlc.ts, ids.ts (UUIDv7), platform.ts, events.ts
│   └── src-tauri/
│       ├── src/
│       │   ├── lib.rs        # builder, plugins, setup
│       │   ├── migrations.rs # SQLite migrations
│       │   ├── windows.rs    # create/show/hide/roll-up note windows, clamp to monitors
│       │   ├── reminders.rs  # desktop reminder scheduler
│       │   ├── auth.rs       # Google sign-in, token refresh, secure token storage
│       │   └── drive.rs      # Drive requests over one open connection
│       ├── capabilities/     # least-privilege permissions per window label
│       └── gen/android/
```

## 4. Feature scope

### 4.1 Simple Sticky Notes parity (all required)
- Notes on the desktop: create, move, resize, close (= hide from desktop, **not** delete).
- Per-note **color**: preset palette (yellow, green, blue, pink, purple, orange, gray, white) plus a custom color picker, with readable text color derived automatically and overridable.
- Per-note **font family and size**, and default font/color/size for new notes (settings).
- **Transparency/opacity** per note (device-local), plus an optional "more transparent when not focused" setting.
- **Always on top** per note (device-local).
- **Roll up**: double-click the title bar to collapse a note to its title bar, double-click again to expand.
- **Notebooks → "Groups"**: put notes in groups and choose to show one group (or all) on the desktop at a time.
- **Show all / hide all / bring all to front / cascade** from the tray and hotkeys.
- **Configurable global hotkeys**: new note, show/hide all, bring to front, open manager, search.
- **Alarms/reminders** on a note: one-time or repeating, with snooze. When due, the note pops to front and a notification shows.
- **Checklists**: TipTap task lists, plus a "convert note to checklist / back" command.
- **Rich text**: bold, italic, underline, strikethrough, highlight, text color, headings, bullet/numbered lists, links.
- **Notes Manager** window: list/grid of all notes, filter by group, open a note on the desktop.
- **Trash** with restore and empty-trash.
- **Start with Windows** (autostart), single instance, tray icon.

### 4.2 Paid-app extras (phased, see §9)
- Pin/favorite notes, **archive**, **tags**, sort (updated, created, title, color, manual).
- **Full-text search** (Arabic-aware) across title and body, filtering by group, tag, color and has-reminder.
- **Version history**: browse and restore earlier versions of a note.
- **End-to-end encryption**: Google Drive stores only ciphertext.
- Duplicate note, note templates, export/import (JSON full backup, Markdown/TXT per note), print.
- Dark mode (note colors get dark variants), snap notes to screen edges and to each other.
- Markdown-style input rules in the editor (`- `, `[] `, `# `, `**bold**`).
- Later backlog: file attachments, word count. Done: images in notes (compressed on insert, stored in the body as data URLs, at most ~1.5 MB per note: `editor/image.ts`, `ImageDialog.tsx`, [ADR 0022](docs/decisions/0022-images-in-notes.md)), Android home-screen widget (a swipeable stack (StackView) of the open group's notes with a group badge and a + button: `NotesWidget.kt` + `NotesWidgetService.kt` read `notes.db` read-only; taps are `com.waraqa.app://note?id=` and `://new` deep links, `share.rs`), Android share target (text or one picture: `MainActivity.kt` turns the share into a `com.waraqa.app://share` deep link, `src-tauri/src/share.rs`, [ADR 0028](docs/decisions/0028-share-pictures.md)), app icon commands (New note, Find a note, Reminders: dynamic shortcuts set in `MainActivity.kt`, deep links `://new`, `://find`, `://reminders`).

### 4.3 Arabic / RTL rules
- Every block node gets `dir="auto"`, so each paragraph takes its direction from its first strong character (use TipTap's text-direction support, or a small extension that adds the attribute).
- UI uses Tailwind **logical** utilities only (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`, `text-start`). Never use `ml-`/`mr-`/`left-`/`right-` for layout.
- Bundle an Arabic-capable font (e.g. IBM Plex Sans Arabic or Noto Naskh Arabic) because Android WebView fonts vary.
- Checklists must render correctly in RTL (checkbox on the start side).

## 5. Data model

IDs are **UUIDv7** generated on the client. Timestamps are stored as UTC epoch ms. Reminders also store an IANA timezone (the user is in `Asia/Damascus`).

### 5.1 Synced entities (client SQLite and cloud storage)
All synced records share an envelope:

```ts
type Envelope = {
  id: string;            // UUIDv7
  type: 'note' | 'group' | 'tag' | 'reminder' | 'settings' | 'keyring';
  hlc: string;           // hybrid logical clock of the latest change (see §6.3)
  deleted: boolean;      // tombstone; real deletes only via empty-trash purge job
  encrypted: boolean;
  payload: string;       // JSON string (or hex nonce+ciphertext once E2EE is on)
};
```

Payloads, each validated with Zod:
- **note**: `title`, `content` (ProseMirror JSON, images included as data URLs), `contentText` (plain text for search/preview), `contentBase` (the `clocks.content` of the body this edit started from, see §6.4), `contentBases?` (that clock and the 9 before it, newest first; missing from older app versions), `color`, `textColor?`, `fontFamily`, `fontSize`, `groupId?`, tags as `"tag:<tagId>": true` fields, `pinned`, `locked?` (read-only; left out while false, so older notes and app versions are unaffected), `fillIn?` (its `{{name}}`s are placeholders for Fill in and copy, [ADR 0024](docs/decisions/0024-fill-in-and-copy.md); left out while false), `paper?` (`dots`/`lines`/`grid` behind the text; left out while plain), `sortOrder?` (place in the manual sort, smallest first; left out until the note is moved), `archivedAt?`, `trashedAt?`, `createdAt`, `updatedAt`, `clocks` (map of field → HLC, used for field-level merge; set elements get their own entries).
- **group**: `name`, `color`, `sortOrder`, `clocks`.
- **tag**: `name`, `color?`, `clocks`.
- **reminder**: `noteId`, `fireAt` (UTC ms), `tz`, `rrule?` (RFC 5545 subset: daily/weekly/monthly/yearly + interval), `snoozedUntil?`, `doneAt?`, `clocks`.
- **settings**: synced user preferences (defaults for new notes, palette, language, theme, note templates).

On the client, entities are also expanded into queryable tables (`notes`, `groups`, `tags`, `note_tags`, `reminders`) plus `notes_fts` (FTS5). The envelope is the unit of sync; the expanded tables are for the UI.

### 5.2 Device-local only (never synced)
- `note_windows`: `note_id`, `x`, `y`, `width`, `height`, `monitor_name`, `visible`, `rolled_up`, `minimized` (shown as a small dot), `opacity`, `always_on_top`, `z_order`, `updated_at`.
- `device_settings`: hotkeys, autostart, visible group, "transparent when unfocused", signed-in account name (tokens live in OS secure storage, never here).
- `notes.local_only` (and `notes.has_conflict`): non-synced columns. A `local_only` note and its reminders stay out of the sync scan, so it never reaches Drive and other devices drop their copy ([ADR 0020](docs/decisions/0020-local-only-notes.md)).
- `outbox`: pending changes, one row per entity (`entity_id`, `hlc`, `envelope`, `created_at`).
- `sync_entities`: the last synced version of every entity (merge input and the base for spotting local changes).
- `sync_state` (key/value): `device_id`, and `state` = `started`, `nextSeq` (own log number), `read` (JSON map other device → last seq applied), `lastStatusAt`, `lastSnapshotAt`.
- `local_revisions`: earlier versions of note bodies: `kind = 'conflict'` (conflict losers) and `kind = 'history'` (version history, last 30 per note, see [ADR 0011](docs/decisions/0011-version-history.md)).

### 5.3 Cloud storage layout (Google Drive `appDataFolder`; each file's name is its whole path)
Every file has exactly **one writer**: the device it belongs to. Details in `docs/sync-protocol.md`.
- `devices/<device_id>.json`: name, platform, `last_seen_at`, `read` vector.
- `log/<device_id>/<seq, 10 digits>.json`: one batch of envelopes this device pushed (append-only, < 3 MB).
- `snapshots/<device_id>.json`: latest envelope of every entity plus the `read` vector it reflects (for new devices and clean-up).

## 6. Sync protocol

Full details (file formats, steps, clean-up) are in `docs/sync-protocol.md`; this is the summary.

### 6.1 Storage and sign-in
- Each device signs in to the user's Google account (auth code + PKCE, scopes `drive.appdata openid email`, `access_type=offline`). Windows uses a `http://127.0.0.1` loopback redirect, Android a `com.waraqa.app:/oauth2redirect` deep link. Rust (`auth.rs`) keeps the refresh token in OS secure storage and hands short-lived access tokens to the TS transport.
- Adding a device = signing in with the same account (no pairing codes). Removing access = signing out, or removing the app's access in the Google account.
- Everything lives in the app folder (`appDataFolder`), laid out as in §5.3. **Each file has exactly one writer**, so devices never overwrite each other and nothing needs locking.

### 6.2 Client sync loop
- Exactly **one** sync engine per device. On desktop it runs in the main (manager) window process, which stays alive hidden in the tray; note windows never sync on their own.
- Every local mutation is written to SQLite and broadcast to the other windows as a Tauri event. Each sync round first compares the tables with `sync_entities` and queues whatever changed in `outbox` ([ADR 0007](docs/decisions/0007-onedrive-sync-implementation.md)).
- **Push**: debounced 0.5 s after the last change: upload the outbox as the next numbered batch `log/<device_id>/<seq>.json` (never overwrite), clear those outbox rows, then pull. A push is never rejected; conflicts are merged on pull. Once a round has gone through in this run, the next one uploads before it lists, in one request, under a file id reserved from Drive ([ADR 0025](docs/decisions/0025-lean-sync-rounds.md)).
- **Pull**: every `syncEvery` seconds (device setting, default 10; every 3 s for 2 min after an edit here or elsewhere, unless the setting is over a minute) while the app is foreground or visible, on window focus, on Android resume, on "Sync now", and after each push. Each round lists the app folder **once** and then works by file id, so a quiet round is one request: after the first full listing, `list()` asks Drive's changes feed (page token) what changed, keeping the folder listing in memory ([ADR 0018](docs/decisions/0018-live-sync.md)). New notes from other devices open as desktop note windows, and both platforms notify about remote changes while the user isn't in the app. Read each other device's next batches by number (no change feed needed: batch numbers say what's new), download up to 6 at a time, apply them per device in `seq` order. Back off exponentially (3 s, 6 s, … to 5 min) while offline or on HTTP 429 (honor `Retry-After`).
- Pull applies changes, then saves the `read` vector. Applying changes must be idempotent (there are no transactions, so a crash only means work is redone).
- A new device starts from the newest snapshot, then reads logs after it. Devices write their own snapshot about daily and delete their own old log batches once every active device (seen in the last 90 days) has read past them.

### 6.3 Hybrid logical clock
`hlc = "<wall ms, 13 digits>-<counter, 4 digits>-<device_id short>"`, which sorts correctly as a plain string. Implement in `lib/hlc.ts` with unit tests (monotonic, merging on receive, behavior under clock skew). Warn when the device clock is more than 2 min off the Drive API's `Date` header.

### 6.4 Merge rules (pure functions in `sync/merge.ts`, heavily unit tested)
There is no server to decide who was first, so merging must give **the same result on every device in any order, applied once or many times** (test this with shuffled and repeated inputs).
- **Field-level last-writer-wins** using `payload.clocks[field]` for every scalar field (title, color, font, group, pinned, archivedAt, trashedAt, deleted, reminder fields, …). Exception: a note deleted for good but edited later elsewhere (any clock newer than `clocks.deleted`) is brought back as a new local change, so the edit isn't lost.
- **Sets** (tags): one field and one clock per element (`tag:<tagId>`), so elements merge one by one (last writer per element).
- **Body (`content`)**: if the local `clocks.content` is the incoming `contentBase` or in its `contentBases`, it's a follow-up edit: take it (and the reverse: keep local). Otherwise the edits were concurrent: keep the body with the newer `clocks.content`, save the other to `local_revisions`, and flag the note with a non-synced `hasConflict` marker so the UI shows "Another version was edited on <device> — view / restore".
- Merging happens on the client, so it still works after E2EE (storage never reads payloads).

### 6.5 Google Drive notes
- Needs a free Google Cloud project with a Desktop-app and an Android OAuth client, published *In production* since 2026-12-15 (Testing mode expires refresh tokens after 7 days). See `docs/google-drive-setup.md`.
- Drive addresses files by id and allows duplicate names: `create` (and `put` without a known id) checks the name first, since a lost reply's upload may land after the round's listing (safe because of one writer per file). `create` skips that only when the upload before it went through and it has a reserved file id, which Drive never uses twice (409). Of two files with one name the newer counts; clean-up removes the other later.
- Keep each log batch under 3 MB (multipart upload limit is 5 MB). Respect throttling (429/503, or 403 `rateLimitExceeded`, + `Retry-After`).
- The folder is hidden from the user (Drive → Settings → Manage apps can delete it). If it's deleted, devices re-upload from their local copies.
- No scheduled jobs anywhere: clean-up is done by each device on its own files.

## 7. Desktop (Windows) specifics
- Note window label: `note-<uuid>`. Config: `decorations: false`, `transparent: true`, `skipTaskbar: true`, `resizable: true`, `alwaysOnTop` from `note_windows`, minimum size 160×120.
- Custom title bar with `data-tauri-drag-region`: color dot/menu, title, roll-up, pin-on-top, close. Double-click toggles roll-up (the window height shrinks to the title bar height; store the expanded height).
- Opacity is done with CSS (background alpha on a transparent window), not a native API.
- Save geometry on `moved`/`resized` events, debounced 300 ms, into `note_windows`. On startup restore visible notes; if a saved position falls outside every current monitor (monitor unplugged), clamp it onto the primary monitor.
- Tray menu: New note · New note from clipboard · Show all · Hide all · Bring all to front · Cascade · Show group ▸ · Notes Manager · Sync now · Settings · Quit.
- Default hotkeys (all configurable): `Ctrl+Alt+N` new note, `Ctrl+Alt+S` show/hide all, `Ctrl+Alt+F` bring to front, `Ctrl+Alt+G` focus the next note, `Ctrl+Alt+M` manager, `Ctrl+Alt+V` new note from the clipboard, `Ctrl+Alt+K` find a note (command palette, [ADR 0015](docs/decisions/0015-command-palette.md)). Hotkeys are registered from TypeScript (`features/desktop/hotkeys.ts`); Settings lists every key of the `Hotkeys` schema.
- Reminders on desktop: `reminders.rs` keeps the next due times in memory (reloaded when reminders change), fires a notification and shows and focuses the note window.
- Capabilities: note windows get only what they need (their own window controls, events, sql). Only the main window may call `drive_fetch` (checked in Rust, `www.googleapis.com` only; the token endpoint is called from Rust), global-shortcut, autostart and clipboard read.

## 8. Android specifics
- One window: masonry grid of colored cards → full-screen editor. A group drawer, search, trash and archive.
- Hardware back button closes the editor/drawers before leaving the app.
- Reminders use `tauri-plugin-notification` scheduling. Re-schedule all future reminders after sync and on app start. **Reminder dedup across devices:** dismissing or completing on any device sets `doneAt` (or moves `fireAt` for repeats), which syncs, and other devices cancel their pending notification.
- Ask for notification (and exact-alarm, if needed) permissions with a clear explanation screen.
- While the app is closed, `SyncCheckWorker.kt` (WorkManager, about every 15 min) runs one full sync round with the app's own engine (`app/mobile/background.ts`) in a WebView without a screen, then redraws the widget. `background.js` stands in for Tauri there, and `background.rs` answers its commands over JNI. App and background take turns (`sync_begin`/`sync_end`), never sync at once ([ADR 0027](docs/decisions/0027-android-background-sync.md)).

## 9. Build phases (work strictly in order; finish, test, then move on)
0. **Spikes** (throwaway branches, write findings to `docs/decisions/`):
   a) Tauri 2 on Windows: transparent frameless always-on-top multi-window, drag, roll-up, geometry restore.
   b) Android build of the same app with `tauri-plugin-sql`.
   c) Confirm the bundled SQLite has **FTS5** on both platforms.
   d) TipTap with mixed Arabic/English paragraphs and RTL checklists.
1. **Desktop local MVP**: notes CRUD, note windows + local geometry, colors/fonts/opacity/on-top/roll-up, rich text + checklists + RTL, groups with show-one-group, Notes Manager, tray, hotkeys, autostart, single instance, trash, desktop reminders.
2. **OneDrive sync** (since replaced by Google Drive, ADR 0014): first a spike (Entra app registration, PKCE sign-in on Windows via loopback, token in secure storage, Graph delta on the app folder; findings to an ADR), then `Transport` interface + OneDrive transport, HLC, outbox, push/pull of log batches, merge, snapshots and clean-up, conflict UI, sync status indicator, sign-in/sign-out in Settings, `docs/onedrive-setup.md`.
3. **Android client** + sign-in through a deep link (Microsoft then, Google now).
4. **Android reminders** + cross-device reminder dedup.
5. **Organize & find**: tags, pin, archive, sort, Arabic-aware FTS search and filters, export/import backup.
6. **Version history** (restore UI over earlier versions kept in log batches, snapshots and the local revision cache; decide how many versions to keep when cleaning up logs). Decided: device-local history only, logs clean up as before ([ADR 0011](docs/decisions/0011-version-history.md)).
7. **E2EE**: random 32-byte master key; wrap it with a key derived from a passphrase (Argon2id) and store the wrapped key as a `keyring` entity; encrypt payloads with XChaCha20-Poly1305 in **Rust** (Tauri commands); keep the master key in OS secure storage (Windows Credential Manager; Android Keystore). Search keeps working because it is local. Write a migration that re-encrypts existing entities. Document what still leaks (entity type, timestamps, sizes). Done: opt-in in Settings; existing data is re-encrypted by re-queuing every entity instead of a SQLite migration ([ADR 0012](docs/decisions/0012-e2ee.md)).
8. **Polish**: dark mode, templates, snapping, print, Markdown export, then backlog items. Done except the backlog ([ADR 0013](docs/decisions/0013-polish.md)).

## 10. Arabic search normalization
Apply the same `normalizeArabic()` to indexed text and to queries (in `db/normalize.ts`): remove tashkeel (U+064B–U+0652, U+0670), remove tatweel (U+0640), map `أ إ آ ٱ → ا`, `ى → ي`, `ؤ → و`, `ئ → ي`, `ة → ه`, and convert Arabic-Indic digits to Latin digits. FTS5 tokenizer: `unicode61 remove_diacritics 2`. Use prefix queries for search-as-you-type. The index also holds each word without a joined prefix (`وال بال كال فال لل ال و`), and query words drop theirs, so حليب / الحليب / والحليب find each other.

## 11. Commands
```bash
# client
cd apps/client
pnpm install
pnpm tauri dev                 # Windows desktop
pnpm tauri android dev         # Android (device/emulator)
pnpm test                      # Vitest (sync, merge, hlc, normalize)
pnpm lint && pnpm typecheck
cd src-tauri && cargo clippy && cargo test
```

## 12. Conventions & rules for Claude Code
- **Ask before adding a dependency** that isn't listed in §2. Prefer official Tauri plugins.
- TypeScript `strict`, no `any`, no non-null `!` without a comment. Validate every payload crossing a boundary (SQLite rows, network, Tauri events) with Zod.
- `sync/` must stay pure TypeScript with injected adapters (storage, transport, clock), so it is fully unit-testable without Tauri. Every bug fix in sync or merge comes with a regression test.
- Never put device-local window fields into a synced payload. Add a test that enforces this.
- Cloud storage only ever holds opaque envelopes; nothing outside the client's merge code reads `payload` (it must work identically once E2EE is on).
- A device writes only its own files in the app folder (one writer per file). Never write or delete another device's files.
- A sync round lists the app folder once and then works by file id; don't add per-file name lookups or listings to a round. The Drive transport lists in full only on its first round, then keeps the listing up to date from Drive's changes feed, so a quiet round is one small `changes` request (tests check both; [ADR 0016](docs/decisions/0016-sync-hardening.md)).
- OAuth tokens live only in OS secure storage, handled in Rust. Never in SQLite, logs, the UI or Git.
- Database changes always go through new Rust migrations. Never edit an applied migration.
- Small, focused commits. Conventional commit messages (`feat(sync): …`, `fix(desktop): …`).
- Record significant decisions as short ADRs in `docs/decisions/NNNN-title.md`.
- UI strings go through i18n (ar + en) from the start; no hard-coded user-facing text.
- When a phase finishes: update this file's phase checklist and `docs/sync-protocol.md` if anything changed.
- **Documentation is part of done.** The owner is new to this stack and relies on the docs, so write them for a non-expert. Any change to setup, build, install or user-visible behavior updates `README.md` and the matching file in `docs/` (`user-guide.md` and the matching `guide/*.md` page, `stack-primer.md`, `developer-setup.md`, `install-desktop.md`, `install-android.md`, `development-workflow.md`) in the same change. Explain *why* in code comments only where the code can't show it.

## 13. Open questions (decide when the phase arrives)
- Final app name and icon.
- Bring OneDrive back as a second provider (its transport is in Git history)?
- When to add Google Drive as a second storage provider.
- Whether to ship file attachments, or many/large images (would need file storage plus encrypted blobs).
