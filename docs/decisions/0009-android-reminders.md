# 0009 — Reminders on Android (phase 4)

Status: **accepted** · 2026-12-03

## Context

On Windows the app runs all day in the tray, so a Rust timer (`reminders.rs`) can fire
reminders. Android stops apps in the background, so a timer inside the app would miss them.
Reminders also live on several devices: finishing one on the PC must silence it on the phone.

## Decision

- **Android's alarm system rings, not the app.** `app/mobile/reminders.ts` hands every future
  reminder to `tauri-plugin-notification` as a scheduled notification (`Schedule.at`, allowed
  in battery-saving idle mode). Android shows it even when the app is closed or the phone
  restarted.
- **Reschedule everything, every time.** On start, when the app comes back to the screen, and
  after every note or reminder change (synced ones included), it cancels all its scheduled
  notifications and schedules the current list again. It also removes shown notifications
  whose reminder is no longer due at that time. That's the cross-device dedup: Done or Snooze
  on any device changes `doneAt`/`fireAt`/`snoozedUntil`, that syncs, and every other device's
  next reschedule drops the old alarm and notification. No extra synced fields.
- **Notification ids** are a stable 31-bit hash of the reminder id (`lib/ids.ts`), because
  Android wants numbers.
- **On time:** the manifest asks for `USE_EXACT_ALARM` (granted at install on Android 13+) and
  `SCHEDULE_EXACT_ALARM` up to Android 12. Fine for a sideloaded app; Google Play would want a
  reason. Without them Android may ring a few minutes late.
- **Permission:** Android 13+ needs the user to allow notifications. A short screen explains why
  the first time there's a reminder, then asks; if refused it says where to turn them on.
- Tapping the notification opens its note; the note shows the same Snooze / Done banner as on
  Windows.

## Consequences

- Swiping a notification away doesn't mark the reminder done: open the note and press Done.
- If the app was fully closed, tapping the notification opens the list, not the note (the tap
  arrives before the page is listening).
- A reminder that came due while no device was running doesn't ring later; its note shows the
  banner when opened.
