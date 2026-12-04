---
title: Home
nav_order: 1
---

# Waraqa (ورقة)

Sticky notes that float on your Windows desktop and sync to an Android phone through your own
Google Drive. There's no server to run, it works offline, and it handles Arabic and English.

[Download the latest version](https://github.com/aaltatan/waraqa/releases/latest){: .btn .btn-primary }
[User guide](user-guide.md){: .btn }

## Download and install

Both files are on the [latest release](https://github.com/aaltatan/waraqa/releases/latest) page.

- **Windows 10 or 11:** download `Waraqa_<version>_x64-setup.exe` and run it. Windows may show
  "Windows protected your PC" because the installer isn't signed with a paid certificate: click
  **More info → Run anyway**. Or run `winget install aaltatan.Waraqa` in PowerShell, which skips
  the warning (once the winget listing is approved). See the [code signing policy](code-signing.md).
- **Android 7.0 or newer:** download `Waraqa_<version>.apk` on the phone and open it. Android asks
  once to allow installing apps from your browser or file manager; allow it, then tap **Install**.

To sync, open **Settings → Google Drive sync → Sign in with Google** on each device and use the
same Google account. See the [user guide](user-guide.md) for everything else.

> **Sign-in is limited for now.** The app's Google registration is in *Testing* mode, so only
> Google accounts added as test users can sign in, and they have to sign in again every 7 days.
> Everything except sync works without signing in. Details: [Google Drive setup](google-drive-setup.md).

## What it does

- Notes as their own windows on the desktop: colors, fonts, transparency, always on top, roll up
  to the title bar, snap to screen edges and to each other.
- Rich text, tables and checklists, with each paragraph taking its own direction (Arabic or English).
- Groups (show one group on the desktop at a time), tags, pin, archive, trash.
- Search that understands Arabic spelling variants (أحمد finds احمد, حليب finds والحليب).
- Reminders, one-time or repeating, with snooze, on Windows and Android.
- Sync through a hidden folder in your own Google Drive, with optional end-to-end encryption.
- Version history, templates, dark mode, print, export to Markdown or text, full backups.

## For developers

New to the stack? Read in this order: [Stack primer](stack-primer.md) →
[Developer setup](developer-setup.md) → [Development workflow](development-workflow.md).
Building and installing: [Windows](install-desktop.md), [Android](install-android.md).
How sync works: [Sync protocol](sync-protocol.md). Why things are built this way:
[Decisions](decisions/README.md).
