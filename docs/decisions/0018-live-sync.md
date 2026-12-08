# 0018 — Live sync: frequent cheap checks, new notes pop up, notifications

Status: **accepted** · 2026-12-08

## Context

The owner wants an edit on the phone to show up on the laptop almost at once, new notes to appear
as desktop notes and on the Android widget, and notifications about other devices' changes, all
with little battery and data use. There is no server of our own, so there is no push: Google
Drive's `changes.watch` needs a public HTTPS webhook.

## Decision

- **Check often, cheaply.** The check interval is a device setting (`syncEvery`, 5 s to 5 min,
  default 10 s; it was a fixed 30 s). After the first full listing, the transport asks Drive's
  changes feed what changed since its page token and keeps the folder listing in memory. A quiet
  round is still one request, but its reply is a few bytes instead of the whole folder. A token
  Drive no longer knows (400/410) means one full listing again. Local edits still upload 1.5 s
  after the last change event.
- **Created vs edited.** The engine marks pulled entities this device had no entry for as new,
  except in its first round (that is the existing notes arriving). The change event carries them
  as `created`.
- **Desktop:** created notes open as note windows if they're in the group shown.
- **Notifications** (`features/sync/notify.ts`, setting `notifyRemote`, on by default): one per
  note, saying new or edited and on which device, or a summary per device for more than 3 notes.
  Each note keeps one notification id, so a newer edit replaces the earlier notification. They are
  skipped while the user is in the app (Windows: the manager or a note window has focus; Android:
  the app is visible).
- **Android while closed:** Android freezes the app's code in the background, and merging lives
  only in TypeScript. A background worker that only checks and notifies was chosen over porting
  the merge: see [ADR 0019](0019-android-background-check.md).

## Consequences

- At 10 s, a desktop left on all day makes about 8,600 tiny requests, far inside Drive's quota.
- The folder listing lives in memory only: each app start does one full listing.
- On Windows, tapping a notification doesn't open the note (the plugin has no actions there yet).
- The Android widget catches up only when the app is open or just left (the worker doesn't change
  notes).
