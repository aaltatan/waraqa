# Waraqa (ورقة)

Sticky notes that float on your Windows desktop and sync to an Android phone through your own
server. Works offline, handles Arabic and English, and needs only one user.

> **Status:** Phase 0 (technical spikes) is in progress. The app can't be installed yet. The
> install guides below explain how it will work, and they get updated each phase as features
> land. See the phase list in [CLAUDE.md §9](CLAUDE.md#9-build-phases-work-strictly-in-order-finish-test-then-move-on).

## Documentation

Read these in this order if you're new to the stack:

| Doc | What it's for |
|---|---|
| [Stack primer](docs/stack-primer.md) | What each technology is, what it does here, and a glossary. Start here. |
| [Developer setup](docs/developer-setup.md) | One-time setup of a Windows PC to run and build the app. |
| [Install the desktop app](docs/install-desktop.md) | Build the Windows installer and install, update or uninstall it. |
| [Install the Android app](docs/install-android.md) | Set up Android tooling, build a signed APK and install it on your phone. |
| [Development workflow](docs/development-workflow.md) | How work is done here: phases, branches, commits, checks, reviews. |
| [Decisions (ADRs)](docs/decisions/README.md) | Why things are built the way they are. |
| [CLAUDE.md](CLAUDE.md) | The full product spec and rules. Claude Code reads it automatically. |

## Repository layout (short version)

```
apps/client/        the app (Windows + Android): React UI + Tauri/Rust shell
apps/client/src-tauri/  the Rust side: windows, tray, hotkeys, database migrations
server/             Django sync server (phase 2)
packages/api-types/ TypeScript types generated from the server API (phase 2)
docs/               everything you're reading now
```

The full layout with every folder explained is in [CLAUDE.md §3](CLAUDE.md#3-repository-layout).

## Everyday commands

Run these in PowerShell from `apps/client`:

```powershell
pnpm install
```

```powershell
pnpm tauri dev
```

The first command downloads libraries; the second starts the desktop app in development mode
with live reload. More commands are in [Development workflow](docs/development-workflow.md).
