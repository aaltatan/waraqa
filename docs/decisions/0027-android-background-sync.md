# 0027 — Android: sync while the app is closed

Status: **accepted** · 2026-12-31 · replaces [ADR 0019](0019-android-background-check.md)

## Context

With the app closed, the phone only *checked* for other devices' changes and announced them. The
notes themselves, and so the home-screen widget, stayed old until the app was opened. The owner wants
real syncing in the background, so the widget is up to date.

Merging lives only in TypeScript (`sync/merge.ts`). A second copy in Kotlin or Rust would have to stay
identical forever, or devices would stop agreeing.

## Decision

The same WorkManager job (`SyncCheckWorker.kt`, about every 15 minutes with a network, Android's
minimum) now runs **the app's own sync code in a page without a screen**:

1. Kotlin opens a plain WebView with the app's own `index.html`. Its files come out of the app's Rust
   library; every other address is refused.
2. `background.js` stands in for Tauri in that page. The page's `invoke` calls go to Kotlin
   (notifications, log) or on to Rust (`background.rs`: database, Google Drive, sign-in, encryption).
   Only the commands syncing needs exist there.
3. `app/mobile/background.ts` runs one normal sync round, then the job redraws the widget.

**One engine at a time.** The app and the background page share a process but each has its own engine,
and two rounds at once could upload under the same batch number. So they take turns (`Turn` in
`background.rs`): the job skips a period if the app is syncing, and the app tries again every second
while the job is. After the job has run, the app first reads everything on screen again and starts a
fresh engine.

**One SQLite.** `background.rs` opens `notes.db` with `sqlx`, the library `tauri-plugin-sql` uses.
Android's own SQLite in the same process wouldn't see the app's locks, and writing with both can damage
the file. `sqlx` became a direct dependency for this (approved by the owner); it must stay the version
the plugin uses.

## Consequences

- The background uploads too: edits that didn't get out when the app was left go up later.
- Notifications come from the same code as the app's (`features/sync/notify.ts`), so their texts are no
  longer kept twice.
- After an app update that changes the database, background syncing waits until the app was opened once.
- A device's first sync, and unlocking encryption, still happen in the open app.
- `shortcut:` calls block the page, so downloads run one by one in the background.
- Reminders are still handed to Android only when the app is opened: one set on another device doesn't
  ring before that, and one finished elsewhere can still ring.
- Android decides the exact time, and battery saving can delay it. Some phone makers stop background
  jobs of apps that aren't allowed to run in the background.
