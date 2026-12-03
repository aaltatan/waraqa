# 0004 — Android build with tauri-plugin-sql (spike 0b)

Status: **superseded** by [0008](0008-android-client.md) (tools installed 2026-12-03) · 2026-11-29

This machine has no Android SDK/NDK, no JDK (`java` not found, `JAVA_HOME` unset) and no
Android Rust targets. Before this spike can run:

1. Install Android Studio (SDK, NDK, platform tools) and set `ANDROID_HOME` and `NDK_HOME`.
2. Use Android Studio's bundled JBR as `JAVA_HOME`.
3. `rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android`
4. In `apps/client`: `pnpm tauri android init`, then `pnpm tauri android dev`.

To check once it runs: the app starts, migrations run, and the FTS5 probe shows `ENABLE_FTS5`
with the same Arabic results as 0002. Also confirm the WebView supports `:has()` / `:dir()`
(0003).
