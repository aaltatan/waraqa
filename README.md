<img src="apps/client/src-tauri/icons/128x128.png" alt="" width="64" align="right">

# Waraqa (ورقة)

Sticky notes that float on your Windows desktop and sync to an Android phone through your own
Google Drive. There's no server to run, it works offline, and it handles Arabic and English.

**[Download](https://github.com/aaltatan/waraqa/releases/latest)** ·
**[Documentation](https://aaltatan.github.io/waraqa/)** ·
**[User guide](https://aaltatan.github.io/waraqa/user-guide.html)**

## Features

**On the Windows desktop**
- Each note is its own window: drag it, resize it, close it (it stays in the Notes Manager).
- Per-note color (8 presets or any color), text color, font, size and transparency.
- Always on top, roll up to just the title bar (double-click it), snap to screen edges and to
  other notes, and fade notes that aren't in use.
- Calm notes: a soft shadow, window buttons that show when the mouse is over the note, a grouped
  note menu (with Color, Font and Size), and a formatting bar you can set to show while typing,
  always or never.
- Fit a note's height, width or both to its text (or double-click its border), show its title only under the mouse, minimize it to a dot, hide every note but one, and a
  right-click menu in the text (spelling corrections, paste as plain text, insert date and time, search the web, change
  case, formatting).
- Notes Manager as cards or a compact list; select several notes to move, archive or merge them
  into one; "locate in manager" from any note.
- A taskbar jump list (New note, Find a note), a tray icon (click it for the Notes Manager) and global hotkeys: new note `Ctrl+Alt+N`, show/hide all `Ctrl+Alt+S`, bring to front
  `Ctrl+Alt+F`, next note `Ctrl+Alt+G`, Notes Manager `Ctrl+Alt+M` (all changeable).
- Starts with Windows if you want, and only ever runs once.

**On Android**
- Colored note cards and a full-screen editor, with groups, search, trash and archive.
- Reminders ring as phone notifications even when the app is closed.
- Edits sync within seconds; new notes from another device pop up on the Windows desktop, and
  both Windows and Android notify you about notes added or edited elsewhere.
- A home-screen widget: the notes of the group you have open as a stack of cards. Swipe up or
  down to go through them, tap one to edit it, and **+** for a new one.
- Touch and hold the app icon for New note, Find a note and Reminders.

**Everywhere**
- Rich text: bold, italic, underline, strike, highlight, text color, headings, lists, links,
  paragraph alignment and line spacing, tables (type `+---+---+` and Enter) with column sums, and bundled JetBrains Mono and MesloLGM Nerd Font.
- Select a word and type a quote or bracket to wrap it; choose your own characters in Settings.
- Pictures in notes: insert, paste or drop one, choose its size and quality, and drag its corner to resize it.
- Checklists with nested items (ticking one ticks the items under it), and "turn this note into a
  checklist" and back.
- Arabic and English side by side: each paragraph takes its own direction, and the whole app
  is available in English or العربية.
- Groups (show one group on the desktop at a time), tags, pin, archive, trash.
- Lock a note so it can't be changed by accident (on every device), and note info (dates, word
  count, group).
- Paper patterns behind the text (dots, lines, grid), a choice of color palettes (standard,
  pastel, bright) plus 16 deeper shades, an accent color for the app's buttons, and a symbols menu.
- Copy a note as Markdown or send it by email or WhatsApp on Windows; share its text to any app on Android.
- Fill in and copy: write a message, formula or code with placeholders such as `{{client}}`, fill each one in once,
  and copy the finished text.
- Search as you type that understands Arabic spelling (أحمد finds احمد, حليب finds والحليب), with
  filters for tag, color and reminders, and several sort orders or your own.
- Links between notes: type `[[` to link to another note, and see which notes link to this one.
- Reminders, one-time or repeating, with snooze (5 minutes to tomorrow morning) and a choice of sound on Windows (or your own .wav file). Done on one device clears it on the others. A list shows what's coming, by date.
- Version history per note, showing what changed, note templates, duplicate, dark mode, print, export as Markdown or
  text, and full backups to a file.

**Sync and privacy**
- Notes sync through a hidden app folder in **your own** Google Drive. Waraqa can't see your
  other files, and there's no Waraqa server.
- Each device works fully offline and catches up when it's back online.
- Any note can be kept on one device only: untick **Sync this note** in its menu.
- Where a note sits on a screen stays on that device; only the note itself syncs.
- Optional end-to-end encryption with a passphrase: Google only ever stores scrambled notes.

## Download and install

Get both files from the **[latest release](https://github.com/aaltatan/waraqa/releases/latest)**.

**Windows 10 or 11:** download `Waraqa_<version>_x64-setup.exe` and run it. Windows may say
"Windows protected your PC", because the installer isn't signed with a paid certificate: click
**More info → Run anyway**. To update, run a newer installer; your notes stay.

Or install with winget, which skips that warning (once the listing is approved):

```powershell
winget install aaltatan.Waraqa
```

Or with [Scoop](https://scoop.sh), which gets every new version as soon as it's released:

```powershell
scoop bucket add waraqa https://github.com/aaltatan/waraqa
scoop install waraqa/waraqa
```

To update it, quit Waraqa from the tray, then run `scoop update` and `scoop update waraqa`.

Signing the installer is in progress: [code signing policy](docs/code-signing.md).

**Android 7.0 or newer:** download `Waraqa_<version>.apk` on your phone and open it. Android asks
once to allow installing apps from your browser or file manager; allow it, then tap **Install**.

**Sync:** on each device, open **Settings → Google Drive sync → Sign in with Google** with the
same Google account.

> Any Google account can sign in. The first time, Google may warn that it hasn't verified the app:
> choose **Advanced → Go to Waraqa**. Everything except sync works without an account. See [Google Drive setup](docs/google-drive-setup.md).

## Using it

The **[user guide](docs/user-guide.md)** covers everything: notes, groups, search, reminders,
templates, backups, sync and encryption, on Windows and Android. The short version:

- **Windows:** the Notes Manager opens at start and hides to the tray when closed. `Ctrl+Alt+N`
  makes a note. The **☰** button on a note has all its options.
- **Android:** tap **+** for a new note, a card to edit it, and **☰** for groups, trash and
  settings.

## Documentation

The same docs are on the **[documentation site](https://aaltatan.github.io/waraqa/)**. If you're
new to the stack, read them in this order:

| Doc | What it's for |
|---|---|
| [User guide](docs/user-guide.md) | How to use the app on Windows and Android. |
| [Stack primer](docs/stack-primer.md) | What each technology is, what it does here, and a glossary. Start here. |
| [Developer setup](docs/developer-setup.md) | One-time setup of a Windows PC to run and build the app. |
| [Build the Windows app](docs/install-desktop.md) | Build the Windows installer and install, update or uninstall it. |
| [Build the Android app](docs/install-android.md) | Set up Android tooling, build a signed APK and install it on your phone. |
| [Development workflow](docs/development-workflow.md) | How work is done here: phases, branches, commits, checks, reviews, releases. |
| [Google Drive setup](docs/google-drive-setup.md) | One-time registration of the app with Google, needed before sign-in works. |
| [Code signing policy](docs/code-signing.md) | How releases get signed (SignPath), and the privacy statement. |
| [Sync protocol](docs/sync-protocol.md) | How devices swap notes through Google Drive (technical). |
| [Decisions (ADRs)](docs/decisions/README.md) | Why things are built the way they are. |
| [CLAUDE.md](CLAUDE.md) | The full product spec and rules. Claude Code reads it automatically. |

## How it's built

| Part | Technology |
|---|---|
| App shell (Windows + Android) | [Tauri 2](https://v2.tauri.app/) (Rust) |
| Interface | React, TypeScript, Vite, Tailwind CSS |
| Editor | TipTap (ProseMirror) |
| Storage on each device | SQLite with FTS5 full-text search |
| Sync | Google Drive `appDataFolder`, hybrid logical clocks, field-level merge |
| Encryption | XChaCha20-Poly1305, key from your passphrase with Argon2id |

```
apps/client/            the app (Windows + Android): React UI + Tauri/Rust shell
apps/client/src/sync/   the sync engine (pure TypeScript, fully unit-tested)
apps/client/src-tauri/  the Rust side: windows, tray, hotkeys, sign-in, database migrations
docs/                   documentation, also published as the documentation site
```

The full layout with every folder explained is in [CLAUDE.md §3](CLAUDE.md#3-repository-layout).

## Building from source

Set up your PC once with [Developer setup](docs/developer-setup.md). Then, in PowerShell from
`apps/client`:

```powershell
pnpm install
```

```powershell
pnpm tauri dev
```

The first command downloads libraries; the second starts the desktop app in development mode
with live reload. Checks before committing:

```powershell
pnpm test; pnpm lint; pnpm typecheck
```

Installers: [Build the Windows app](docs/install-desktop.md) and
[Build the Android app](docs/install-android.md). Publishing a new version:
[Development workflow → Releases](docs/development-workflow.md#releases).

## License

[MIT](LICENSE): free to use, change and share, including in other projects, as long as the
copyright notice stays with it. No warranty.
