---
title: Getting started
nav_order: 2
---

# Getting started
{: .no_toc }

Install Waraqa, write your first note, and learn the parts of the window.
{: .fs-6 .fw-300 }

1. TOC
{:toc}

---

## Install on Windows

1. Open the [latest release](https://github.com/aaltatan/waraqa/releases/latest) page and download
   `Waraqa_<version>_x64-setup.exe`.
2. Run the file. Windows may show **"Windows protected your PC"**, because the installer isn't
   signed with a paid certificate. Click **More info**, then **Run anyway**
   ([why](../code-signing.md)).
3. Follow the installer. Waraqa starts when it's done.

Prefer the command line? Run `winget install aaltatan.Waraqa` in PowerShell. It skips the warning
(once the winget listing is approved).

Or, if you use [Scoop](https://scoop.sh):

```powershell
scoop bucket add waraqa https://github.com/aaltatan/waraqa
scoop install waraqa/waraqa
```

Use one way only: if Waraqa is already installed with the setup file, uninstall it first (leave
**Delete the application data** unticked, so your notes stay).

To update later, download and run the newer installer. With Scoop, quit Waraqa from the tray icon,
then run `scoop update` and `scoop update waraqa`. Your notes stay either way.

## Install on Android

1. On the phone, open the [latest release](https://github.com/aaltatan/waraqa/releases/latest)
   page and download `Waraqa_<version>.apk`.
2. Open the downloaded file. The first time, Android asks to allow installing apps from your
   browser or file manager: allow it, go back, and tap **Install**.
3. Open Waraqa from your app list.

The Android app is described in [Waraqa on Android](android.md).

## Your first note

When Waraqa starts, the **Notes Manager** opens. Click **+ New note**, or press `Ctrl+Alt+N`
anywhere in Windows. A new note appears on the desktop, ready for typing. There's no Save button:
everything you type is kept straight away.

![A sticky note with a checklist and the formatting bar at the bottom](../assets/screenshots/note.jpg)

The parts of a note:

- **☰ menu** (top left): every command for this note. Right-clicking the title bar opens it too.
- **Title**: click **☰ → Rename** (or press `F2`) to name the note. Without a name it says
  "Untitled".
- **2/6**: shown on checklists, how many items are ticked.
- **✕**: takes the note off the desktop. The note itself stays in the Notes Manager.
- **Formatting bar** (bottom): undo and redo, bold, italic, underline, strike, heading,
  highlight, text color, lists and checklist, then link, the note's color dot, font and size. It
  shows while you type in the note.

## The Notes Manager and the tray icon

The Notes Manager lists all your notes. Closing its window doesn't quit Waraqa: it keeps running
as an icon in the system tray, by the clock, so your notes stay on the desktop.

- **Click** the tray icon (or press `Ctrl+Alt+M`) to open the Notes Manager again.
- **Double-click** it for a new note.
- **Right-click** it for the tray menu: new note, new note from the clipboard, show or hide all
  notes, bring them to the front, cascade, show one group, sync now, settings and **Quit**.

{: .tip }
If you don't see the icon, click the small **^** arrow by the clock: Windows hides some tray icons
there. You can drag it out to keep it visible.

## Next steps

- [Notes on the desktop](desktop-notes.md): move, resize, color, roll up.
- [Writing in a note](writing.md): checklists, formatting, Arabic.
- [Sync between devices](sync.md): the same notes on your PC and phone.
