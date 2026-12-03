---
title: Stack primer
nav_order: 3
---

# Stack primer

You don't need to know any of these tools to use or own this project. This page explains what
each piece is, why it's here, and where it lives, so the rest of the docs make sense.

## The big picture

```
 Windows PC                                Android phone
┌──────────────────────────────┐          ┌──────────────────────────┐
│ Waraqa desktop app           │          │ Waraqa Android app       │
│  ┌────────────────────────┐  │          │  (same code, phone UI)   │
│  │ UI: React + TipTap     │  │          │                          │
│  │ (runs in a WebView)    │  │          │                          │
│  ├────────────────────────┤  │          │                          │
│  │ Shell: Tauri (Rust)    │  │          │                          │
│  │ windows, tray, hotkeys │  │          │                          │
│  ├────────────────────────┤  │          ├──────────────────────────┤
│  │ Local DB: SQLite       │  │          │ Local DB: SQLite         │
│  └───────────┬────────────┘  │          └────────────┬─────────────┘
└──────────────┼───────────────┘                       │
               │      HTTPS: upload changes / download │
               └──────► Your Google Drive ◄────────────┘
                   (Waraqa's hidden app folder)
```

- **One codebase, two apps.** The same React UI and Rust shell build into a Windows `.exe` and
  an Android `.apk`. The UI just looks different on a phone.
- **Every device has its own full copy of your notes** in a small database file, so the app
  works with no internet. When online, it quietly swaps changes through your Google Drive.
- **There's no server of our own.** Each device signs in to your Google account and keeps
  its changes in a hidden app folder in your Google Drive. Each device writes only
  its own files there and reads the others', so they never overwrite each other.
- **Google Drive only stores the changes.** It never needs to read your notes, so you can turn on
  end-to-end encryption: notes are scrambled on your device with a key only your devices have.

## The pieces

### On your devices (the client, `apps/client/`)

| Tool | What it is | Why it's here |
|---|---|---|
| **Tauri 2** | A framework for building desktop and mobile apps where the UI is a web page and the "engine" is Rust. | Small, fast apps (a few MB, unlike Electron's 100+ MB). Can make the frameless, transparent, always-on-top windows sticky notes need. Builds for Windows and Android from one codebase. |
| **Rust** | A programming language that compiles to fast native code. | Tauri's engine is written in it. Our Rust code (`src-tauri/src/`) creates note windows, the tray icon, global hotkeys, reminders and database migrations. |
| **WebView2** | Microsoft Edge's engine, built into Windows 11. | Tauri draws the UI with it. Android uses its own built-in WebView. |
| **React** | A library for building user interfaces from components. | Everything you see inside a window: the note editor, the Notes Manager, settings. |
| **TypeScript** | JavaScript with types, so many mistakes get caught before the code runs. | All UI and sync code. Set to `strict` mode. |
| **Vite** | A build tool and dev server for web code. | Bundles the UI, and reloads it instantly while developing. |
| **Tailwind CSS** | Styling written as short class names (`p-2`, `text-start`) right in the markup. | Fast, consistent styling. We use only "logical" classes (`ms-`, `pe-`, `start-`) so the layout flips correctly for Arabic. |
| **TipTap** | A rich-text editor built on ProseMirror. | Bold, lists, checklists, colors and links inside notes. Stores each note as structured JSON. |
| **SQLite** | A database that's a single file on disk. | Each device's notes, plus window positions, the outbox of unsent changes and sync state. |
| **FTS5** | SQLite's built-in full-text search. | Fast search across all notes, including Arabic (with our normalization, see CLAUDE.md §10). |
| **Zustand** | A tiny state library for React. | Short-lived UI state (which panel is open). The database stays the source of truth. |
| **Zod** | Checks that data has the shape we expect. | Every note coming from the database, the network or another window is checked before use, so bad data can't crash the app or corrupt notes. |

### In the cloud (from phase 2)

| Tool | What it is | Why it's here |
|---|---|---|
| **Google Drive** | Google's cloud storage; every Google account has 15 GB free. | Holds the change files devices swap, in a hidden folder only Waraqa can see. Each user uses their own, so there's nothing for us to host or pay for. |
| **Drive API** | Google's web API for Google Drive. | The app uploads, lists and downloads its files through it. |
| **Google Cloud project + OAuth clients** | A free, one-time setup in Google's console that gives the app its IDs. | Needed so users can sign in and give the app access to its own folder (and nothing else). |
| **OAuth + PKCE** | The standard "Sign in with Google" flow for apps, opened in your browser. | The app never sees your password; it gets a token that only works for its own folder. Tokens are kept in Windows Credential Manager / Android Keystore. PKCE is a one-time secret the app makes for each sign-in, so a stolen sign-in reply is useless to anyone else. |

### Tools you run (not shipped in the app)

| Tool | What it does |
|---|---|
| **pnpm** | Installs JavaScript libraries and runs scripts (`pnpm tauri dev`). Like npm, but faster and stricter. |
| **cargo** / **rustup** | Rust's build tool and its installer. Tauri calls cargo for you. |
| **Vitest** | Test runner for the TypeScript code. |
| **ESLint** / **Prettier** / **clippy** | Catch bugs and format code consistently, so style never needs discussing. |
| **Git** | Tracks every change to the code, so anything can be reviewed or undone. |
| **Android Studio** | Only needed for its Android SDK, build tools and Java. You won't write code in it. |

## How a change to a note flows (simplified)

1. You type in a note window. The editor saves the note to the local SQLite database.
2. The change is also written to the **outbox** table and announced to the app's other windows,
   so the Notes Manager updates at once.
3. About 1.5 seconds after you stop typing, the app **pushes** the outbox: it uploads it as a
   new numbered file in Google Drive.
4. Your phone **pulls** every 30 seconds (and when you open it): it asks Google Drive which files
   are new, downloads the other devices' change files and applies them to its own database.
5. If both devices edited the same note while offline, the app **merges** them field by field.
   If both edited the text itself, it keeps the newest and saves the other as a version you can
   restore. Nothing is silently lost.

Where a note sits on your desktop (position, size, transparency, on top or not) **never
syncs**: each device keeps its own layout.

## Glossary

| Term | Meaning |
|---|---|
| **ADR** | Architecture Decision Record: a short note in `docs/decisions/` explaining one decision and why. |
| **APK** | The Android app file you install on a phone. |
| **Capability** | A Tauri permission file (`src-tauri/capabilities/`). Each window is allowed only the system features it needs. |
| **App folder** | A hidden folder in your Google Drive that only this app can access (`appDataFolder`). You can delete it in Drive → Settings → Manage apps. |
| **E2EE** | End-to-end encryption: notes are encrypted on your device, so Google Drive only sees scrambled bytes. |
| **Passphrase** | The password you choose for encryption. It unlocks the real key on each new device. It can't be recovered, so keep it somewhere safe. |
| **Argon2id / XChaCha20-Poly1305** | The two standard algorithms Waraqa uses: the first turns your passphrase into a key slowly (to resist guessing), the second encrypts the notes. |
| **Conflict** | The same note's text was changed on two devices before they synced. Both versions are kept; the note shows a banner so you can pick. |
| **Credential Manager** | Windows' built-in safe for passwords and tokens (Control Panel → Credential Manager). Waraqa's sign-in is stored there as "Waraqa Google". |
| **Deep link** | An address like `com.waraqa.app:/oauth2redirect` that opens an app instead of a web page. The phone's sign-in uses it to come back to Waraqa. |
| **Developer Mode** | A Windows setting that, among other things, lets programs make symbolic links. The Android build needs it. |
| **Envelope** | The wrapper every synced record travels in: id, type, clock, deleted flag, payload. |
| **HLC** | Hybrid logical clock: a timestamp that still orders changes correctly when device clocks disagree. |
| **Keystore** | The file holding the key that signs your Android app. Lose it and you can't update the installed app. |
| **Migration** | A numbered script that changes the database structure. Never edited once applied. |
| **Outbox** | The local list of changes not yet uploaded to Google Drive. |
| **Payload** | The actual note data inside an envelope (title, content, color…). |
| **Pull / push** | Download the other devices' changes / upload yours. |
| **Snapshot** | A file holding every note at one moment, so a new device doesn't have to replay all history. |
| **RTL** | Right-to-left text, as in Arabic. |
| **Spike** | A short throwaway experiment to prove something works before building on it (phase 0). |
| **Tombstone** | A "this was deleted" marker kept so other devices learn about the deletion. |
| **UUIDv7** | A random ID that also sorts by creation time. Every note gets one. |
| **WebView** | A browser engine embedded inside an app window. |
