---
title: Build the Android app
nav_order: 6
---

# Install the Android app

> **Status:** phase 4. The app runs on **Android 7.0 or newer** (almost every phone still in
> use), reminders included.

The app isn't on Google Play. You build an `.apk` file on your PC and install it on your phone
directly ("sideloading"). That's normal for a personal app and is safe because you built it.

## Part A: one-time PC setup

You need the Android SDK, the Android NDK and Java. Android Studio installs all three. You'll
use it only once, for setup.

### A1. Install Android Studio

```powershell
winget install --id Google.AndroidStudio
```

Open Android Studio and click through the first-run wizard (choose **Standard**).

### A2. Install the SDK parts

In Android Studio: **More Actions → SDK Manager** (or **Settings → Languages & Frameworks →
Android SDK**).

- **SDK Platforms** tab: tick the newest Android version.
- **SDK Tools** tab: tick
  - Android SDK Build-Tools
  - NDK (Side by side)
  - Android SDK Command-line Tools (latest)
  - Android SDK Platform-Tools

Click **Apply** and wait for the downloads.

### A3. Set environment variables

These tell Tauri where everything is. Run each line in PowerShell:

```powershell
[System.Environment]::SetEnvironmentVariable("JAVA_HOME", "C:\Program Files\Android\Android Studio\jbr", "User")
```

```powershell
[System.Environment]::SetEnvironmentVariable("ANDROID_HOME", "$env:LocalAppData\Android\Sdk", "User")
```

```powershell
$ndk = Get-ChildItem -Name "$env:LocalAppData\Android\Sdk\ndk" | Select-Object -Last 1; [System.Environment]::SetEnvironmentVariable("NDK_HOME", "$env:LocalAppData\Android\Sdk\ndk\$ndk", "User")
```

**Close and reopen PowerShell**, then check:

```powershell
"$env:JAVA_HOME | $env:ANDROID_HOME | $env:NDK_HOME"
```

All three should show real paths.

### A4. Add Android targets to Rust

```powershell
rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
```

### A5. Turn on Windows Developer Mode

The build links the compiled app into the Android project with a *symbolic link*, which Windows
only allows when Developer Mode is on. **Settings → System → Advanced** (on older Windows:
**For developers**) → **Developer Mode: on**.

## Part B: create your signing key (once, keep it forever)

Android only installs apps that are **signed**. The key also proves updates come from you:
**if you lose this key, you can't update the installed app.** You'd have to uninstall it and
install again, which wipes the phone's local data (sync would bring your notes back, but it's
still a hassle).

### B1. Create the key

```powershell
& "$env:JAVA_HOME\bin\keytool.exe" -genkey -v -keystore "$env:USERPROFILE\waraqa-upload.jks" -storetype JKS -keyalg RSA -keysize 2048 -validity 10000 -alias upload
```

It asks for a password and some name details (any values are fine). Remember the password.

### B2. Back it up

Copy `C:\Users\<you>\waraqa-upload.jks` and its password to a safe place (a password manager
is ideal). **Never put it inside the project folder or in Git.**

### B3. Tell the build where the key is

Create the file `apps/client/src-tauri/gen/android/keystore.properties` with:

```properties
password=<the password from B1>
keyAlias=upload
storeFile=C:\\Users\\<you>\\waraqa-upload.jks
```

(Double backslashes are required in this file.) This file is git-ignored; the build reads it to
sign the app (`gen/android/app/build.gradle.kts`, following the
[Tauri signing guide](https://v2.tauri.app/distribute/sign/android/)).

## Part C: build the APK

```powershell
cd C:\Users\aaltt\dev\published\mobile\waraqa\apps\client
```

```powershell
pnpm tauri android build --apk --target aarch64
```

`--target aarch64` builds only for 64-bit ARM, which covers essentially every phone from the
last several years, and keeps the file small. Leave it off to build for all phone types.

Find the APK:

```powershell
Get-ChildItem .\src-tauri\gen\android\app\build\outputs\apk -Recurse -Filter *.apk
```

Use the one under `release`. If its name ends in `-unsigned.apk`, Part B3 is missing and the
phone will refuse it.

## Part D: install on your phone

Pick one way.

### Option 1: copy the file (simplest)

1. Copy the `.apk` to your phone (USB cable, Google Drive, Telegram "Saved Messages", etc.).
2. Open it on the phone from the Files app.
3. Android asks to allow installs from that app (**Install unknown apps**): allow it.
4. If Google Play Protect warns about an unknown app, choose **Install anyway**. It warns
   because the app isn't from the Play Store.

### Option 2: USB cable with adb (fastest for repeated installs)

1. On the phone: **Settings → About phone**, tap **Build number** 7 times to unlock
   Developer options. Then **Settings → System → Developer options → USB debugging: on**.
2. Plug in the phone and accept the "Allow USB debugging?" prompt.
3. Install (the `-r` keeps your data when updating):

```powershell
& "$env:ANDROID_HOME\platform-tools\adb.exe" install -r <path to the .apk>
```

### First run

- Tap **☰** (top corner) → **Settings** → **Sign in with Google**, and sign in with the same
  account as on your PC. The browser opens, then sends you back to the app; your notes sync in.
- Using the app: tap a card to edit it, **+** makes a new note, **☰** shows groups, Trash and
  Settings. The phone's back button closes the note, the menu or the current page.
- After you sign in, or the first time a note has a reminder, the app explains why it wants to show
  notifications, then Android asks. Say **Allow**, or reminders and news from your other devices
  stay silent.

## Updating

Build a new APK (Part C) and install it the same way. As long as it's signed with the **same
key**, it updates in place and keeps your notes.

## Trying it during development

With the phone connected by USB (Option 2 steps 1–2), or an emulator running (Android Studio →
**More Actions → Virtual Device Manager** → ▶ on a device), this runs the app with live reload:

```powershell
pnpm tauri android dev
```

## Troubleshooting

| Problem | Fix |
|---|---|
| `JAVA_HOME` / `ANDROID_HOME` / `NDK_HOME` not set | Redo A3, then reopen PowerShell. |
| "App not installed" on the phone | APK is unsigned (see Part B3), or an older copy was signed with a different key: uninstall the old one first. |
| `adb` shows no devices | Accept the USB debugging prompt on the phone; try another cable or USB port; set the USB mode to "File transfer". |
| "Failed to create a symbolic link" | Turn on Developer Mode (A5). |
| Reminders don't ring | Android Settings → Apps → Waraqa → Notifications: turn them on. Some phones (Xiaomi, Huawei, Samsung) also stop alarms of "unused" apps: set Waraqa's battery use to **Unrestricted**. |
| Build fails with an NDK error | In SDK Manager, check NDK (Side by side) is installed, then redo the `NDK_HOME` line in A3. |
