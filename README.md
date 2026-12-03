# Waraqa (ورقة)

Sticky notes that float on your Windows desktop and sync to an Android phone through your own
Google Drive (no server to run). Works offline and handles Arabic and English.

> **Status:** All phases (0–8) are built. Sync is not yet tried against a real Google account:
> the app first has to be registered ([Google Drive setup](docs/google-drive-setup.md)).
> See the phase list in [CLAUDE.md §9](CLAUDE.md#9-build-phases-work-strictly-in-order-finish-test-then-move-on).

## Using the app (Windows)

- **Notes Manager** opens at start. Closing it hides it to the tray icon by the clock; click
  the icon (or press `Ctrl+Alt+M`) to bring it back. **Quit** is in the tray menu.
- **New note:** `Ctrl+Alt+N`, the tray menu, or **+ New note** in the manager (inside a group, the
  note goes into that group). A new note is ready for typing straight away.
- **Move** a note by dragging its title bar, **resize** from its edges. Drop it near a screen
  edge or another note and it snaps into line. **Double-click** the title bar to roll it up to
  just the title, and again to unroll.
- Title bar buttons: **☰** note menu (color, text color, font, size, opacity, group, reminder,
  checklist, duplicate, save as template, export as Markdown or text, print, trash), **pin** keeps the note above other windows, **✕** closes it. Closing only
  takes it off the desktop; the note stays in the manager.
- The formatting bar at the bottom of a focused note has bold, italic, underline, strike,
  heading, highlight, text color, lists, checklist and link.
- **Groups:** create them in the manager, put notes in them, and use **Show only this group on
  desktop** (or tray → Show group) to see one group at a time.
- **Trash:** trashed notes can be restored or deleted forever from **Trash** in the manager.
- **Find notes:** the box above the cards searches titles and text as you type (Arabic too:
  أحمد finds احمد, حليب finds والحليب). Next to it: filter by tag, color or "with reminder", and
  the sort order (last edited, created, title, color). Pinned notes always come first.
- **Tags, pin, archive:** in the note menu. Type a tag name and press Enter to add it; click a tag
  to take it off. **Archive** takes a note off the desktop and out of the list; find it under
  **Archive** in the manager. Rename or delete tags in Settings → Tags.
- **Backup:** Settings → Backup → **Export backup…** saves everything to one `.json` file;
  **Import backup…** brings notes back from one (it adds and updates, never deletes).
- **Version history:** note menu → **Version history** lists earlier versions of the text (one
  is kept when you start editing after a pause, at most every 10 minutes, and for edits that
  arrive from your other devices). **Restore** brings one back; the text it replaces is kept
  too, so a restore can be undone. Each device keeps the last 30 versions per note.
- **Reminders:** note menu → Reminder. When it's due the note pops up with a banner (Snooze 10
  min / Done) and Windows shows a notification. Repeating reminders move to the next date when
  you press Done.
- **Templates:** note menu → **Save as template**. Then **New from template…** next to
  **+ New note** in the manager starts a note with that text, color and font. Delete templates
  in Settings → Templates. Templates sync to your other devices.
- **Settings** (manager or tray): language (English/العربية), theme (same as Windows, light or
  dark), defaults for new notes, start with Windows, fade unfocused notes, Google Drive sync and the
  global hotkeys.
- **Sync:** Settings → Google Drive sync → **Sign in with Google**. Your browser opens; sign in
  and come back. Notes then sync about every 30 seconds and shortly after each edit (tray →
  **Sync now** to do it at once). The manager's sidebar shows when it last synced. Where notes
  sit on this screen stays on this computer. If a note was edited on two devices at the same
  time, it shows a banner: look at the other version and pick one.
- **Encryption (optional):** Settings → Google Drive sync → End-to-end encryption: choose a
  passphrase, and Google Drive only gets scrambled notes. On each other device, type the same
  passphrase once (until then it shows "locked" and doesn't sync). A forgotten passphrase can't
  be recovered. What Google can still see: [ADR 0012](docs/decisions/0012-e2ee.md).

## Using the app (Android 7.0 or newer)

- Your notes show as colored cards. Tap one to edit it; **+** makes a new note.
- **☰** opens the menu: all notes, notes without a group, your groups, **+ New group**, Trash
  and Settings (sign in with Google there to sync).
- In a note, **☰** at the top has color, text color, font, group, tags, reminder, pin, archive,
  checklist, duplicate, save as template, export as Markdown or text, trash and version history.
  Once you have templates, **New from template…** sits at the top of the note list.
- Settings → Theme switches dark mode (or follows the phone's setting).
- Search, filters and sort sit above the cards, like on Windows. **☰** → **Archive** shows archived
  notes; Settings has Tags and Backup (you choose where the file goes, e.g. Downloads or Drive).
- **Reminders** ring as a phone notification even when the app is closed; tap it to open the
  note, then **Snooze 10 min** or **Done**. The first reminder asks you to allow notifications.
  Done (or Snooze) on one device also clears the reminder on your other devices once they sync.
- The phone's back button closes the note, the menu or the page you're on.
- Build and install it with [Install the Android app](docs/install-android.md).

## Documentation

Read these in this order if you're new to the stack:

| Doc | What it's for |
|---|---|
| [Stack primer](docs/stack-primer.md) | What each technology is, what it does here, and a glossary. Start here. |
| [Developer setup](docs/developer-setup.md) | One-time setup of a Windows PC to run and build the app. |
| [Install the desktop app](docs/install-desktop.md) | Build the Windows installer and install, update or uninstall it. |
| [Install the Android app](docs/install-android.md) | Set up Android tooling, build a signed APK and install it on your phone. |
| [Development workflow](docs/development-workflow.md) | How work is done here: phases, branches, commits, checks, reviews. |
| [Google Drive setup](docs/google-drive-setup.md) | One-time registration of the app with Google, needed before sign-in works. |
| [Sync protocol](docs/sync-protocol.md) | How devices swap notes through Google Drive (technical). |
| [Decisions (ADRs)](docs/decisions/README.md) | Why things are built the way they are. |
| [CLAUDE.md](CLAUDE.md) | The full product spec and rules. Claude Code reads it automatically. |

## Repository layout (short version)

```
apps/client/        the app (Windows + Android): React UI + Tauri/Rust shell
apps/client/src-tauri/  the Rust side: windows, tray, hotkeys, database migrations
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
