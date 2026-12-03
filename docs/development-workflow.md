# Development workflow and best practices

How work is done in this repo. Claude Code follows the binding rules in
[CLAUDE.md §12](../CLAUDE.md#12-conventions--rules-for-claude-code); this page explains them for
a human and adds the day-to-day routine.

## The routine

1. **Work in phase order** ([CLAUDE.md §9](../CLAUDE.md#9-build-phases-work-strictly-in-order-finish-test-then-move-on)).
   Each phase is finished and tested before the next starts, so there's always a working app.
2. **One branch per piece of work**, e.g. `spike/phase-0`, `feat/note-windows`. `main` always
   holds working code.
3. **Small commits** with [Conventional Commit](https://www.conventionalcommits.org/) messages:
   `feat(desktop): roll up note on title double-click`, `fix(sync): keep tags on merge`. The
   part in brackets is the area (`desktop`, `sync`, `editor`, `auth`…).
4. **Run the checks** (below) before merging a branch.
5. **Review the change** before it lands: in the Claude app, open the diff pane. You don't need
   to understand every line. Check that the files touched match what was asked, that tests were
   added, and that no secrets appear.
6. **Record big decisions** as an ADR in [docs/decisions/](decisions/README.md).
7. **Update docs in the same change** whenever setup, build, install or behavior changes.

## Checks

| Where | Command | What it catches |
|---|---|---|
| `apps/client` | `pnpm lint` | Bug patterns and style problems in TypeScript |
| `apps/client` | `pnpm typecheck` | Type errors |
| `apps/client` | `pnpm test` | Broken logic (sync, merge, clocks, Arabic search) |
| `apps/client/src-tauri` | `cargo clippy` | Bug patterns in Rust |
| `apps/client/src-tauri` | `cargo test` | Broken Rust logic (window placement, sign-in) |

> `pnpm format` rewrites the TypeScript files in the house style (Prettier). Run it before committing.

## Code rules, in plain words

**Correctness and safety**
- **Never lose a note.** Deleting moves to Trash; only "Empty trash" really deletes. Sync merges
  instead of overwriting.
- **Check all data at the edges.** Anything read from the database, the network or another
  window goes through a Zod schema first.
- **TypeScript `strict`, no `any`.** Types catch mistakes early; `any` switches that off.
- **Every sync or merge bug fix comes with a test** that would have caught it, so it can't come
  back.

**Architecture**
- **The sync engine (`src/sync/`) is pure TypeScript**, with no Tauri code inside, so it's tested
  quickly and thoroughly without starting the app.
- **Window layout never syncs** (position, size, opacity, on-top). A test enforces this.
- **Google Drive only stores sealed envelopes.** All logic is on the client, so encryption can be
  added later without changing how files are stored.
- **One writer per file.** Each device writes only its own files in the Google Drive app folder, so
  devices can never overwrite each other's changes.
- **Database changes only through new migrations.** Never edit one that has already run, or
  existing installs break.

**Security**
- **Least privilege.** Each window gets only the Tauri permissions it needs
  (`src-tauri/capabilities/`). Note windows can't make network requests.
- **No secrets in Git.** Sign-in tokens, the Android keystore and its password and `.env`
  files stay out of the repo. (Google's client IDs and the desktop "client secret" aren't real secrets: Google says an installed app can't keep one.)
- **Sign-in tokens live only in the OS's secure storage** (Windows Credential Manager, Android
  Keystore), handled by the Rust side. Never in the database, logs or the UI.
- **Least access to Google Drive:** the app asks only for its own folder, never your other files.

**Arabic and languages**
- **Every user-facing string goes through i18n** (Arabic + English), never hard-coded.
- **Logical CSS only** (`ms-`, `pe-`, `start-`, `text-start`), never `ml-`/`right-`, so layouts
  mirror correctly in Arabic.
- **Each paragraph sets its own direction** (`dir="auto"`), so mixed Arabic/English notes read
  correctly.

**Dependencies**
- **Ask before adding a library** not listed in [CLAUDE.md §2](../CLAUDE.md#2-tech-stack-decided-dont-change-without-asking).
  Every dependency is code you inherit and must keep updated.

**Code style**
- Formatting is automatic (Prettier, ruff format, rustfmt). Code uses blank lines generously:
  after each statement or small group, before `return`, and around every block.

## Never commit

| File | Why |
|---|---|
| `*.jks`, `keystore.properties` | Android signing key and password |
| `.env`, `*.local` | Local secrets and settings |
| `node_modules/`, `target/`, `dist/`, `.venv/` | Build output, regenerated on demand |
| `*.db` | Your personal notes database |

## When a phase finishes

- Phase checklist in CLAUDE.md updated.
- `docs/sync-protocol.md` updated if the protocol changed (from phase 2).
- Install and setup docs match reality (try them).
- Branch merged into `main`.
