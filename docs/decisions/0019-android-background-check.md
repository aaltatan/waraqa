# 0019 — Android: notify about other devices' changes while the app is closed

Status: **replaced** by [ADR 0027](0027-android-background-sync.md) · 2026-12-08

## Context

Android freezes the app's page (and so its sync loop) once you leave it. The owner wants a
notification when a note is added or edited on another device even then. Merging lives only in
TypeScript (`sync/merge.ts`), and a second copy of it in Kotlin or Rust would have to stay
identical forever.

## Decision

A WorkManager job (`SyncCheckWorker.kt`) runs about every 15 minutes (Android's minimum) when
there is a network, and only while the app is not open. It **only reads**:

1. Kotlin reads `notes.db` read-only, as the widget does: the device id, the `read` vector, the
   note ids, the language and the `notifyRemote` setting. It keeps its own "already announced"
   vector in SharedPreferences and uses the further of that and `read`.
2. Rust (`src-tauri/src/background.rs`, called over JNI as `RemoteCheck.check`) gets an access
   token from the stored refresh token, lists the app folder, and downloads only the other
   devices' log batches after that vector. That's at most 20 per device, or 3 for a device not read
   yet. If the master key is stored it decrypts payloads for the titles; without it the
   notification has no title. It returns the notes that device changed (a batch can also hold notes it
   only uploaded again, such as all of them when encryption is turned on; the note's clock says who
   changed it), the device names and the
   new vector.
3. Kotlin posts the notifications (the same wording and ids as `features/sync/notify.ts`, so the
   app's and the worker's notification for a note replace each other). Tapping one opens the note
   through the `com.waraqa.app://note?id=` link. Then it saves the vector.

Nothing is written to Drive or to the database: the app applies the batches when it next syncs.

**Spike result.** The worker can run with no activity. `android-native-keyring-store` takes the
worker's context directly (`AndroidContext::new` + `Store::new_with_context`, no `ndk-context`),
and HTTPS uses bundled roots (`webpki-roots`), so it needs no Android setup.

New dependencies: Rust `jni` 0.21 (already in the tree through the keyring store) and Gradle
`androidx.work:work-runtime`.

## Consequences

- A download has no time limit while data keeps arriving, so a big batch gets through on slow
  internet; it gives up after 60 s of silence and the next check tries again.
- Each batch is downloaded twice: once by the worker, once by the app.
  `shortcut: no hand-off of downloaded batches to the app; add one if data use matters.`
- Reminders are scheduled on the phone only when the app syncs: one set on another device while the
  phone app is closed doesn't ring there until the app has been opened, and one marked done
  elsewhere can still ring.
- The home-screen widget still shows changes only after the app syncs (opening it, or leaving it).
- Notification strings are duplicated in Kotlin (`TEXTS` in `SyncCheckWorker.kt`): keep them in
  step with `sync.notify*` in `src/i18n`.
- A revoked sign-in makes the worker fail quietly; the app reports it when opened.
