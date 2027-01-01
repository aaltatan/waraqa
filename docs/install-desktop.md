---
title: Build the Windows app
nav_order: 5
---

# Install the desktop app (Windows)

> **Status:** usable from the end of **phase 1**. Before that you can build an installer, but
> it only contains a spike (experiment), not a real notes app.

You build the installer yourself from the code. There's no app store involved.

## Before you start

Finish [Developer setup](developer-setup.md) (everything is already on this PC).

## 1. Build the installer

```powershell
cd C:\Users\aaltt\dev\published\mobile\waraqa\apps\client
```

```powershell
pnpm install
```

```powershell
pnpm tauri build
```

This makes an optimized release build. It takes a few minutes the first time.

## 2. Find the installer

Tauri makes two installers. Use the **setup `.exe`**.

```powershell
Get-ChildItem .\src-tauri\target\release\bundle -Recurse -Include *.exe, *.msi
```

- `bundle\nsis\Waraqa_<version>_x64-setup.exe`: **use this one.** Installs for your Windows
  user only, no admin needed.
- `bundle\msi\Waraqa_<version>_x64_en-US.msi`: an alternative for installing for all users
  (needs admin). You don't need it.

The `.exe` is a single file. Copy it to any other Windows PC to install there too.

## 3. Install

1. Double-click the setup `.exe`.
2. Windows SmartScreen may say **"Windows protected your PC"**. That's because the app isn't
   signed with a paid code-signing certificate, not because anything is wrong. Click
   **More info → Run anyway**.
3. Follow the installer. The app appears in the Start menu, and its icon in the tray (the
   area by the clock; click the `^` arrow if it's hidden).

## 4. First run

- Turn on **Start with Windows** in Settings if you want your notes back after every restart.
- Default hotkeys: `Ctrl+Alt+N` new note, `Ctrl+Alt+S` show/hide all, `Ctrl+Alt+F` bring all
  to front, `Ctrl+Alt+G` next note, `Ctrl+Alt+M` Notes Manager. All can be changed in Settings.
- To sync: Settings → Google Drive sync → **Sign in with Google**. The installer only signs in if
  the app was registered and its client IDs put in `apps/client/src-tauri/.env` before building
  ([google-drive-setup.md](google-drive-setup.md)).

## Updating

Build a new installer (steps 1–2) and run it. It replaces the old version and **keeps your
notes** and your **Start with Windows** choice. (Up to version 0.1.24, updating turned Start with Windows off:
tick it again once after installing a newer version.) There's no auto-update; that would need a signing key and a place to host updates, and
isn't planned.

## Where your data lives

| What | Where |
|---|---|
| The app | `%LOCALAPPDATA%\Waraqa\` |
| Your notes database and settings | `%APPDATA%\com.waraqa.app\` |

To open the data folder, paste `%APPDATA%\com.waraqa.app` into the File Explorer address bar.
Copying that folder while the app is closed is a full local backup. (Phase 5 adds a proper
export/import.)

## Uninstall

**Settings → Apps → Installed apps → Waraqa → Uninstall.** Your notes folder,
`%APPDATA%\com.waraqa.app`, stays behind unless you tick **Delete the application data** in the
uninstaller. You can also delete it by hand later.

## Troubleshooting

| Problem | Fix |
|---|---|
| Notes are off-screen after unplugging a monitor | They're moved back onto the main screen at the next start. If not, use **Cascade** from the tray menu. |
| Hotkey does nothing | Another program already uses that combination. Pick a different one in Settings. |
| Two copies seem to run | Only one copy can run; the second just focuses the first. Check the tray. |
| App won't start after an update | Uninstall, reinstall. Your notes in `%APPDATA%` are kept. |
