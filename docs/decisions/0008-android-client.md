# 0008 — The Android client (phase 3)

Status: **accepted** · 2026-12-03

## Context

Phase 3 brings the same app to Android: one window instead of desktop notes, and Microsoft
sign-in without a loopback address. ADR 0004 (the Android spike) was blocked on tools; they're
installed now.

## Decision

- **One codebase, one page, two shells.** `main.tsx` picks the mobile shell
  (`app/mobile/MobileApp.tsx`) when the WebView reports Android, else the desktop manager or a
  note window. Notes, groups, sync, settings and the editor (`editor/useNoteEditor.ts`, shared
  with note windows) are the same code.
- **Back button:** Android's back button goes back in the WebView history. While a note, the
  drawer, Trash or Settings is open, the app keeps one extra history entry, so back closes that
  first and only leaves the app from the main list.
- **Sign-in:** the same `auth.rs` on both platforms. Android opens the browser with redirect
  `waraqa://auth`; `tauri-plugin-deep-link` brings the reply back to the app. The refresh token
  lives in the Android Keystore through `android-native-keyring-store` (same family as the
  Windows store; Tauri already sets up what it needs).
- **Oldest Android: 7.0 (API 24)**, Tauri's default and the Keystore store's minimum. Older
  phones' built-in WebViews are too old for the UI.
- **Capabilities:** hotkeys and autostart moved to `capabilities/desktop.json` (Windows only).
- **Release signing** reads the git-ignored `gen/android/keystore.properties`; without it debug
  builds still work.

## Consequences

- The Android project (`src-tauri/gen/android/`) is generated once and committed; regenerating it
  would drop the signing block.
- Building on Windows needs Developer Mode (symbolic links).
- Not yet on the phone: reminders (phase 4), search and archive (phase 5), renaming or deleting
  groups (do it on the PC; it syncs), a bundled Arabic font (Android's own Noto Arabic is used).
