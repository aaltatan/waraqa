---
title: Development workflow
nav_order: 8
---

# Development workflow and best practices

How work is done in this repo. Claude Code follows the binding rules in
[CLAUDE.md §12](https://github.com/aaltatan/waraqa/blob/main/CLAUDE.md#12-conventions--rules-for-claude-code); this page explains them for
a human and adds the day-to-day routine.

## The routine

1. **Work in phase order** ([CLAUDE.md §9](https://github.com/aaltatan/waraqa/blob/main/CLAUDE.md#9-build-phases-work-strictly-in-order-finish-test-then-move-on)).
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
  files stay out of the repo. The Google client IDs and desktop "client secret" live in
  `apps/client/src-tauri/.env` (template: `.env.example`), not in the code.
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
- **Ask before adding a library** not listed in [CLAUDE.md §2](https://github.com/aaltatan/waraqa/blob/main/CLAUDE.md#2-tech-stack-decided-dont-change-without-asking).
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

## Releases

A release is a numbered version on GitHub with the Windows installer and the Android APK
attached, so people can download them from the
[Releases page](https://github.com/aaltatan/waraqa/releases).

1. Pick the new version number, e.g. `0.2.0`, and put it in all three places:
   `apps/client/package.json`, `apps/client/src-tauri/tauri.conf.json` and
   `apps/client/src-tauri/Cargo.toml`. Android uses the one in `tauri.conf.json`, and the
   APK's version must go up or phones refuse the update.
2. Build both apps: [Windows](install-desktop.md) (`pnpm tauri build`) and
   [Android](install-android.md) (`pnpm tauri android build --apk --target aarch64`, signed
   with your key).
3. Add the new version's section at the top of `CHANGELOG.md` (what was added, changed and
   fixed, in plain words), then commit it with the version change on `main` and push it.
4. From the repository folder, give the APK a readable name and create the release with the
   GitHub CLI (`gh`):

```powershell
$v = "0.2.0"
Copy-Item "apps\client\src-tauri\gen\android\app\build\outputs\apk\universal\release\app-universal-release.apk" "Waraqa_$v.apk"
gh release create "v$v" --title "Waraqa $v" --generate-notes `
  "apps\client\src-tauri\target\release\bundle\nsis\Waraqa_${v}_x64-setup.exe" "Waraqa_$v.apk"
Remove-Item "Waraqa_$v.apk"
```

`--generate-notes` lists the commits since the last release; to use the changelog text instead,
replace it with `--notes "..."` or paste that version's section on GitHub afterwards. The documentation site updates by itself whenever `docs/` changes on `main`.

5. Nothing to do for winget: publishing the release starts the **winget** workflow on GitHub
   (Actions tab), which opens the pull request that adds the new version to winget, so
   `winget upgrade` finds it. Microsoft reviews it, usually within a few days.

6. Nothing to do for Scoop either: the **scoop** workflow puts the new version and its checksum in
   `bucket/waraqa.json` and commits that to `main`. This repository is the "bucket" people add, so
   people get it with their next `scoop update`, with no review and no token to set up.
   Run `git pull` on `main` afterwards to get that commit.

If the scoop workflow fails, open **Actions → scoop → Run workflow** to try again; it always uses
the newest release. The installer must keep its name, `Waraqa_<version>_x64-setup.exe`. To do the
step by hand instead, run this on `main`, then commit and push the file:

```powershell
& "$(scoop prefix scoop)\bin\checkver.ps1" waraqa -Dir "$PWD\bucket" -Update
```

The winget workflow needs a GitHub token saved once as a repository secret, because it opens the
pull request in your name:

1. On GitHub: your picture → **Settings → Developer settings → Personal access tokens → Tokens
   (classic) → Generate new token (classic)**. Tick only **public_repo**, pick an expiry, and copy
   the token.
2. In this repository: **Settings → Secrets and variables → Actions → New repository secret**.
   Name it `WINGET_TOKEN` and paste the token.

**First listing (once only).** The workflow can only add a *new version* of a package winget
already knows. The very first version has to be submitted by hand with Microsoft's
`wingetcreate` tool (`winget install Microsoft.WingetCreate`), which asks a few questions
(name, publisher, license, description) and opens the pull request in your name after a GitHub
sign-in in the browser:

```powershell
wingetcreate new "https://github.com/aaltatan/waraqa/releases/download/v$v/Waraqa_${v}_x64-setup.exe"
```

This was done for 0.1.3: [microsoft/winget-pkgs#496851](https://github.com/microsoft/winget-pkgs/pull/496851).
Volunteer moderators review new packages, which can take days or weeks; don't open a second
one meanwhile. Until it is merged, the winget workflow fails on every release with "…/Waraqa was
not found", and that's expected. Once it is merged, open the newest failed **winget** run in the
Actions tab and click **Re-run jobs**: winget then gets the newest version, and later releases
go through by themselves.

When the token expires, the workflow fails (you get an email): make a new one the same way. If
the workflow ever fails, you can do the same step by hand with Microsoft's `wingetcreate` tool:

```powershell
wingetcreate update aaltatan.Waraqa --version $v --urls "https://github.com/aaltatan/waraqa/releases/download/v$v/Waraqa_${v}_x64-setup.exe" --submit
```

Pushing a `v*` tag also starts the **Windows installer** workflow on GitHub (Actions tab), which
builds the installer on GitHub's machines. Once SignPath has approved the project, that build is
the one that gets signed ([code signing policy](code-signing.md)).
