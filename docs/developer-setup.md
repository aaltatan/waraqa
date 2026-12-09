---
title: Developer setup
nav_order: 4
---

# Developer setup (Windows)

One-time setup to run and build Waraqa on a Windows PC. Each step says how to check whether
you already have it.

Run commands in **PowerShell**. After installing something, close and reopen PowerShell so it
picks up the new `PATH`.

## Status of this PC (checked 2026-11-29)

| Tool | Needed for | Status |
|---|---|---|
| Visual Studio C++ build tools | Compiling Rust on Windows | ✅ installed (VS Community 2022 and 2026) |
| WebView2 | Showing the UI | ✅ installed (comes with Windows 11) |
| Rust 1.100 | Tauri | ✅ installed |
| Node.js 22 | UI build | ✅ installed |
| pnpm 12 | JS packages | ✅ installed |
| Git 2.52 | Version control | ✅ installed |
| Android Studio + Java | Android app only | ✅ installed (SDK 37, NDK 30, Java 25 from Android Studio), see [Install the Android app](install-android.md) |

So the desktop side is ready. On a new PC, follow the steps below.

## 1. Microsoft C++ build tools

Rust needs Microsoft's C++ linker on Windows.

1. Download **Build Tools for Visual Studio** (or Visual Studio Community) from
   <https://visualstudio.microsoft.com/downloads/>.
2. In the installer, tick the **Desktop development with C++** workload and install.

## 2. WebView2

Already part of Windows 11. On Windows 10, install the "Evergreen Bootstrapper" from
<https://developer.microsoft.com/microsoft-edge/webview2/>.

## 3. Rust

```powershell
winget install --id Rustlang.Rustup
```

Check it worked (after reopening PowerShell):

```powershell
rustc --version
```

## 4. Node.js and pnpm

```powershell
winget install --id OpenJS.NodeJS.LTS
```

```powershell
winget install --id pnpm.pnpm
```

## 5. Git

```powershell
winget install --id Git.Git
```

## 6. A Google account

Sync uses your Google Drive, so you need a Google account (a Gmail account works). Registering
the app with Google is a one-time step described in `docs/google-drive-setup.md`. Nothing to
install.

## 7. Get the code and run it

```powershell
cd C:\Users\aaltt\dev\published\mobile\waraqa\apps\client
```

```powershell
pnpm install
```

```powershell
pnpm tauri dev
```

The first `pnpm tauri dev` compiles all the Rust libraries and takes several minutes. Later
runs take seconds. Edits to the UI (`src/`) appear instantly; edits to Rust (`src-tauri/`)
make the app restart by itself.

The dev app keeps its own Google sign-in and encryption key in Windows Credential Manager
("Waraqa Google (dev)", "Waraqa encryption (dev)"), apart from the installed app's. So it starts
signed out even when the installed Waraqa is signed in, and anything you try in it reaches your
Google Drive only if you sign in to it yourself. Its notes database is still the installed app's
(`%APPDATA%\com.waraqa.app\`). To try things on an empty database instead, give it another app
id:

```powershell
pnpm tauri dev --config '{\"identifier\":\"com.waraqa.dev\"}'
```

## Editor (optional)

If you want to read the code, **VS Code** with these extensions works well: *rust-analyzer*,
*Tauri*, *ESLint*, *Prettier*, *Tailwind CSS IntelliSense*, *Python*, *Ruff*.

## Troubleshooting

| Problem | Fix |
|---|---|
| `link.exe not found` or `MSVC` errors | Step 1 is missing: install the C++ workload. |
| `pnpm` or `cargo` "not recognized" | Reopen PowerShell. If still missing, reinstall that step. |
| Port 1420 already in use | Another `pnpm tauri dev` is still running. Close it, or end the `node` process in Task Manager. |
| Rust build fails after an update | Run `cargo clean` in `apps/client/src-tauri`, then try again. |
