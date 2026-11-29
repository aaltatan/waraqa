# CLAUDE.md — Waraqa (ورقة): synced sticky notes

> Working name `waraqa`, easy to rename (search & replace `waraqa`).
> Goal: a **Simple Sticky Notes**–style desktop app for **Windows** with notes floating on the
> desktop, plus an **Android** app. Notes sync through the owner's own server. Single user,
> several devices.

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
  to the server.
- **Offline first:** every device works fully offline. Sync happens in the background when the
  server is reachable.
- **Arabic first-class:** correct RTL/mixed-direction text in notes and an Arabic/English UI.

## 2. Tech stack (decided, don't change without asking)

| Layer | Choice |
|---|---|
| Client shell | **Tauri 2** (Rust), targets: Windows + Android |
| Client UI | **React + TypeScript (strict) + Vite + Tailwind CSS** |
| Editor | **TipTap** (ProseMirror): StarterKit, TaskList/TaskItem, Underline, TextStyle, Color, Highlight, FontFamily, Link, Placeholder |
| Client storage | **SQLite** via `tauri-plugin-sql` (migrations defined in Rust), FTS5 for search |
| Client state | Zustand (UI state) + repository layer over SQLite (source of truth) |
| Validation | **Zod** schemas for every synced payload |
| HTTP | `tauri-plugin-http` (requests go out from Rust, so no CORS problems) |
| Tauri plugins | sql, http, notification, global-shortcut, autostart, single-instance, window-state **not used** (own geometry table), os, log |
| Server | **Django + Django Ninja** (WSGI), Python 3.12+, managed with **uv** |
| Server DB | SQLite in dev, **MySQL on PythonAnywhere** in prod; keep ORM code portable (no DB-specific SQL) |
| Hosting | **PythonAnywhere** (no WebSockets, so sync uses push-on-change + periodic pull, see §6) |
| JS tooling | pnpm, ESLint, Prettier, Vitest |
| Py tooling | ruff (lint+format), pytest + pytest-django, type hints everywhere |

## 3. Repository layout

```
waraqa/
├── CLAUDE.md
├── docs/
│   ├── decisions/            # ADRs: one short markdown file per significant decision
│   ├── sync-protocol.md      # keep in sync with §6 when the protocol changes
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
│   │   ├── crypto/           # E2EE (phase 7), behind an interface from day one
│   │   ├── db/               # SQL migrations mirror, repositories, Arabic normalization
│   │   ├── i18n/             # ar / en, RTL layout
│   │   └── lib/              # hlc.ts, ids.ts (UUIDv7), platform.ts, events.ts
│   └── src-tauri/
│       ├── src/
│       │   ├── lib.rs        # builder, plugins, setup
│       │   ├── migrations.rs # SQLite migrations
│       │   ├── windows.rs    # create/show/hide/roll-up note windows, clamp to monitors
│       │   ├── tray.rs
│       │   ├── shortcuts.rs
│       │   └── reminders.rs  # desktop reminder scheduler
│       ├── capabilities/     # least-privilege permissions per window label
│       └── gen/android/
├── server/
│   ├── pyproject.toml
│   ├── config/               # settings (base/dev/prod), urls, wsgi
│   ├── devices/              # Device model, token auth, pairing
│   ├── sync/                 # Entity, EntityRevision, UserCursor, push/pull services, Ninja router
│   └── tests/
└── packages/api-types/       # TS types generated from Ninja's OpenAPI (openapi-typescript)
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
- **End-to-end encryption**: the server stores only ciphertext.
- Duplicate note, note templates, export/import (JSON full backup, Markdown/TXT per note), print.
- Dark mode (note colors get dark variants), snap notes to screen edges and to each other.
- Markdown-style input rules in the editor (`- `, `[] `, `# `, `**bold**`).
- Later backlog: images/attachments, Android home-screen widget and share target (both need native Kotlin), word count.

### 4.3 Arabic / RTL rules
- Every block node gets `dir="auto"`, so each paragraph takes its direction from its first strong character (use TipTap's text-direction support, or a small extension that adds the attribute).
- UI uses Tailwind **logical** utilities only (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`, `text-start`). Never use `ml-`/`mr-`/`left-`/`right-` for layout.
- Bundle an Arabic-capable font (e.g. IBM Plex Sans Arabic or Noto Naskh Arabic) because Android WebView fonts vary.
- Checklists must render correctly in RTL (checkbox on the start side).

## 5. Data model

IDs are **UUIDv7** generated on the client. Timestamps are stored as UTC epoch ms. Reminders also store an IANA timezone (the user is in `Asia/Damascus`).

### 5.1 Synced entities (client SQLite and server)
All synced records share an envelope:

```ts
type Envelope = {
  id: string;            // UUIDv7
  type: 'note' | 'group' | 'tag' | 'reminder' | 'settings' | 'keyring';
  hlc: string;           // hybrid logical clock of the latest change (see §6.3)
  deleted: boolean;      // tombstone; real deletes only via empty-trash purge job
  encrypted: boolean;
  payload: string;       // JSON string (or base64 ciphertext once E2EE is on)
};
```

Payloads, each validated with Zod:
- **note**: `title`, `content` (ProseMirror JSON), `contentText` (plain text for search/preview), `color`, `textColor?`, `fontFamily`, `fontSize`, `groupId?`, `tagIds[]`, `pinned`, `archivedAt?`, `trashedAt?`, `createdAt`, `updatedAt`, `clocks` (map of field → HLC, used for field-level merge).
- **group**: `name`, `color`, `sortOrder`, `clocks`.
- **tag**: `name`, `color?`, `clocks`.
- **reminder**: `noteId`, `fireAt` (UTC ms), `tz`, `rrule?` (RFC 5545 subset: daily/weekly/monthly/yearly + interval), `snoozedUntil?`, `doneAt?`, `clocks`.
- **settings**: synced user preferences (defaults for new notes, palette, language, theme).

On the client, entities are also expanded into queryable tables (`notes`, `groups`, `tags`, `note_tags`, `reminders`) plus `notes_fts` (FTS5). The envelope is the unit of sync; the expanded tables are for the UI.

### 5.2 Device-local only (never synced)
- `note_windows`: `note_id`, `x`, `y`, `width`, `height`, `monitor_name`, `visible`, `rolled_up`, `opacity`, `always_on_top`, `z_order`, `updated_at`.
- `device_settings`: hotkeys, autostart, visible group, "transparent when unfocused", server URL.
- `outbox`: pending changes (`entity_id`, `envelope`, `attempts`, `last_error`, `created_at`).
- `sync_state`: `cursor` (last server_seq), `last_pull_at`, `last_push_at`, `device_id`.
- `local_revisions`: the base version of entities with pending outbox changes (needed for 3-way merge).

### 5.3 Server models (Django)
- `Device`: `id`, `name`, `platform`, `token_hash` (store a SHA-256 hash, never the raw token), `created_at`, `last_seen_at`, `revoked_at`.
- `Entity`: `id` (UUID, PK), `type`, `payload` (TextField), `encrypted`, `hlc`, `deleted`, `server_seq` (BigInteger, indexed), `updated_by` (FK Device), `updated_at`.
- `EntityRevision`: `entity` FK, `payload`, `hlc`, `encrypted`, `device` FK, `created_at`. Server-side version history works with E2EE because it just stores blobs.
- `SeqCounter`: single row, incremented inside `transaction.atomic()` with `select_for_update()` to hand out monotonic `server_seq`.
- Single user: no `User` FK needed now, but keep a `owner` FK to `auth.User` on `Device` and `Entity` so multi-user stays possible.

## 6. Sync protocol

### 6.1 Endpoints (Django Ninja, prefix `/api/v1`)
| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | liveness + server time (for clock-skew warnings) |
| POST | `/pair/start` | (authed device) creates a one-time pairing code, valid 5 min |
| POST | `/pair/claim` | `{code, device_name, platform}` → `{device_id, token}` |
| GET | `/sync/pull?since=<seq>&limit=500` | `{changes: Envelope&{server_seq}[], cursor, has_more}` |
| POST | `/sync/push` | `{changes: Envelope[]}` → `{accepted: {id, server_seq}[], conflicts: {id, current: Envelope}[]}` |
| GET | `/entities/{id}/revisions` | revision list (id, hlc, device, created_at) |
| GET | `/revisions/{rev_id}` | full revision payload |
| GET/DELETE | `/devices`, `/devices/{id}` | list and revoke devices |

- Auth: `Authorization: Bearer <device token>` via Ninja `HttpBearer`. The first device is created with a management command: `uv run manage.py create_device "Desktop"`, which prints the token once.
- Pairing a phone: the desktop shows a QR code with `{server_url, pairing_code}` (plus the wrapped key material once E2EE exists), and the phone scans it.

### 6.2 Client sync loop
- Exactly **one** sync engine per device. On desktop it runs in the main (manager) window process, which stays alive hidden in the tray; note windows never sync on their own.
- Every local mutation is written to SQLite, then appended to `outbox` and broadcast to the other windows as a Tauri event (`entity:changed`).
- **Push**: debounced 1.5 s after the last change, then immediately pull.
- **Pull**: every 30 s while the app is foreground or visible, on window focus, on Android resume, on "Sync now", and after each push. Back off exponentially (to 5 min) while offline.
- Server rule on push: accept if `incoming.hlc > stored.hlc` (or the entity is new), otherwise return it in `conflicts` with the current server envelope.
- On a conflict, or on pulling a change for an entity that has a pending outbox entry, the **client merges** (§6.4) and re-pushes with a new HLC.
- Pull applies changes in a single SQLite transaction and then advances `cursor`. Applying changes must be idempotent.

### 6.3 Hybrid logical clock
`hlc = "<wall ms, 13 digits>-<counter, 4 digits>-<device_id short>"`, which sorts correctly as a plain string. Implement in `lib/hlc.ts` with unit tests (monotonic, merging on receive, behavior under clock skew).

### 6.4 Merge rules (pure functions in `sync/merge.ts`, heavily unit tested)
- **Field-level last-writer-wins** using `payload.clocks[field]` for every scalar field (title, color, font, group, pinned, archivedAt, trashedAt, reminder fields, …).
- **Sets** (`tagIds`): add-wins union computed from base/local/remote (3-way).
- **Body (`content`)**: if only one side changed since the base, take it. If both changed, keep the side with the newer HLC as the current body, save the other side as a revision, and flag the note with a non-synced `hasConflict` marker so the UI shows "Another version was edited on <device> — view / restore".
- Merging happens on the client, so it still works after E2EE (the server never needs to read payloads).

### 6.5 PythonAnywhere notes
- WSGI only, no WebSockets or long-running workers. Use a PythonAnywhere **scheduled task** for housekeeping (purge tombstones older than 90 days once all devices have pulled past them, trim revisions to the last N per note).
- Free web apps must be renewed in the dashboard every few months; mention this in the deploy docs.
- Serve over HTTPS only. Set `ALLOWED_HOSTS`, `SECURE_*` settings, and rate-limit `/pair/claim`.

## 7. Desktop (Windows) specifics
- Note window label: `note-<uuid>`. Config: `decorations: false`, `transparent: true`, `skipTaskbar: true`, `resizable: true`, `alwaysOnTop` from `note_windows`, minimum size 160×120.
- Custom title bar with `data-tauri-drag-region`: color dot/menu, title, roll-up, pin-on-top, close. Double-click toggles roll-up (the window height shrinks to the title bar height; store the expanded height).
- Opacity is done with CSS (background alpha on a transparent window), not a native API.
- Save geometry on `moved`/`resized` events, debounced 300 ms, into `note_windows`. On startup restore visible notes; if a saved position falls outside every current monitor (monitor unplugged), clamp it onto the primary monitor.
- Tray menu: New note · Show all · Hide all · Bring all to front · Cascade · Show group ▸ · Notes Manager · Sync now · Settings · Quit.
- Default hotkeys (all configurable): `Ctrl+Alt+N` new note, `Ctrl+Alt+S` show/hide all, `Ctrl+Alt+F` bring to front, `Ctrl+Alt+M` manager.
- Reminders on desktop: `reminders.rs` keeps the next due times in memory (reloaded when reminders change), fires a notification and shows and focuses the note window.
- Capabilities: note windows get only what they need (their own window controls, events, sql). Only the main window gets http, global-shortcut and autostart.

## 8. Android specifics
- One window: masonry grid of colored cards → full-screen editor. A group drawer, search, trash and archive.
- Hardware back button closes the editor/drawers before leaving the app.
- Reminders use `tauri-plugin-notification` scheduling. Re-schedule all future reminders after sync and on app start. **Reminder dedup across devices:** dismissing or completing on any device sets `doneAt` (or moves `fireAt` for repeats), which syncs, and other devices cancel their pending notification.
- Ask for notification (and exact-alarm, if needed) permissions with a clear explanation screen.

## 9. Build phases (work strictly in order; finish, test, then move on)
0. **Spikes** (throwaway branches, write findings to `docs/decisions/`):
   a) Tauri 2 on Windows: transparent frameless always-on-top multi-window, drag, roll-up, geometry restore.
   b) Android build of the same app with `tauri-plugin-sql`.
   c) Confirm the bundled SQLite has **FTS5** on both platforms.
   d) TipTap with mixed Arabic/English paragraphs and RTL checklists.
1. **Desktop local MVP**: notes CRUD, note windows + local geometry, colors/fonts/opacity/on-top/roll-up, rich text + checklists + RTL, groups with show-one-group, Notes Manager, tray, hotkeys, autostart, single instance, trash, desktop reminders.
2. **Server + sync**: Django Ninja project, device tokens, `create_device` command, push/pull, HLC, outbox, merge, conflict UI, sync status indicator. Then deploy to PythonAnywhere.
3. **Android client** + QR pairing.
4. **Android reminders** + cross-device reminder dedup.
5. **Organize & find**: tags, pin, archive, sort, Arabic-aware FTS search and filters, export/import backup.
6. **Version history** (server revisions + restore UI; local revision cache).
7. **E2EE**: random 32-byte master key; wrap it with a key derived from a passphrase (Argon2id) and store the wrapped key as a `keyring` entity; encrypt payloads with XChaCha20-Poly1305 in **Rust** (Tauri commands); keep the master key in OS secure storage (Windows Credential Manager; Android Keystore). Search keeps working because it is local. Write a migration that re-encrypts existing entities. Document what still leaks (entity type, timestamps, sizes).
8. **Polish**: dark mode, templates, snapping, print, Markdown export, then backlog items.

## 10. Arabic search normalization
Apply the same `normalizeArabic()` to indexed text and to queries (in `db/normalize.ts`): remove tashkeel (U+064B–U+0652, U+0670), remove tatweel (U+0640), map `أ إ آ ٱ → ا`, `ى → ي`, `ؤ → و`, `ئ → ي`, `ة → ه`, and convert Arabic-Indic digits to Latin digits. FTS5 tokenizer: `unicode61 remove_diacritics 2`. Use prefix queries for search-as-you-type.

## 11. Commands
```bash
# client
cd apps/client
pnpm install
pnpm tauri dev                 # Windows desktop
pnpm tauri android dev         # Android (device/emulator)
pnpm test                      # Vitest (sync, merge, hlc, normalize)
pnpm lint && pnpm typecheck
pnpm gen:api                   # regenerate packages/api-types from the server OpenAPI

# server
cd server
uv sync
uv run manage.py migrate
uv run manage.py create_device "Desktop"
uv run manage.py runserver
uv run pytest
uv run ruff check . && uv run ruff format .
```

## 12. Conventions & rules for Claude Code
- **Ask before adding a dependency** that isn't listed in §2. Prefer official Tauri plugins.
- TypeScript `strict`, no `any`, no non-null `!` without a comment. Validate every payload crossing a boundary (SQLite rows, network, Tauri events) with Zod.
- `sync/` must stay pure TypeScript with injected adapters (storage, transport, clock), so it is fully unit-testable without Tauri. Every bug fix in sync or merge comes with a regression test.
- Never put device-local window fields into a synced payload. Add a test that enforces this.
- The server never parses `payload` (it must work identically once E2EE is on). Keep business logic on the client.
- Database changes always go through new migrations (Rust for the client, Django for the server). Never edit an applied migration.
- Small, focused commits. Conventional commit messages (`feat(sync): …`, `fix(desktop): …`).
- Record significant decisions as short ADRs in `docs/decisions/NNNN-title.md`.
- UI strings go through i18n (ar + en) from the start; no hard-coded user-facing text.
- When a phase finishes: update this file's phase checklist and `docs/sync-protocol.md` if anything changed.
- **Documentation is part of done.** The owner is new to this stack and relies on the docs, so write them for a non-expert. Any change to setup, build, install or user-visible behavior updates `README.md` and the matching file in `docs/` (`stack-primer.md`, `developer-setup.md`, `install-desktop.md`, `install-android.md`, `development-workflow.md`) in the same change. Explain *why* in code comments only where the code can't show it.

## 13. Open questions (decide when the phase arrives)
- Final app name and icon.
- MySQL on PythonAnywhere vs a paid plan with Postgres.
- Whether to ship images/attachments (would need file storage plus encrypted blobs).
- Android home-screen widget (native Kotlin plugin) priority.
