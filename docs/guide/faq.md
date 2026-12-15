---
title: Questions and answers
nav_order: 11
---

# Questions and answers
{: .no_toc }

1. TOC
{:toc}

---

## Is Waraqa free?

Yes. It's free and open source, with no ads and no account of ours to sign up for. The code is on
[GitHub](https://github.com/aaltatan/waraqa).

## Do I need a Google account?

Only to sync between devices. Everything else works without signing in, and fully offline.

## I closed a note. Where did it go?

Closing (**✕**) only takes a note off the desktop. Open the Notes Manager (`Ctrl+Alt+M`), then
click the card, or right-click it → **Show on desktop**. Notes are only deleted from the **Trash**,
and Waraqa always asks first.

## All my notes disappeared from the desktop

Probably one of these:

- You pressed `Ctrl+Alt+S`, which hides all notes. Press it again to bring them back.
- A group is selected, so only that group's notes show. Use tray menu → **Show group ▸ All notes**.
- Waraqa isn't running. Start it from the Start menu.

## A note is off the screen

If a note was on a monitor that's no longer connected, Waraqa moves it back onto your main screen
the next time it opens that note. You can also use tray menu → **Cascade** to bring every note into view.

## Windows says "Windows protected your PC"

The installer isn't signed with a paid certificate, so Windows doesn't recognize it yet. Click
**More info → Run anyway**, or install with `winget install aaltatan.Waraqa`. See the
[code signing policy](../code-signing.md).

## I can't find the tray icon

Click the small **^** arrow by the clock. Windows often hides new tray icons there; drag it next to
the clock to keep it in view.

## A hotkey doesn't work

Another program may already use that key combination. Settings shows a message when Waraqa can't
use a key. Pick a different combination in **Settings → Global hotkeys**.

## A reminder didn't go off

- On Windows, Waraqa must be running (it's fine in the tray). Tick **Start with Windows** in
  Settings so it's always there.
- On Android, allow notifications for Waraqa. Some phones also stop apps to save battery: set
  Waraqa's battery use to *unrestricted* in the phone's app settings.

## Sync asks me to sign in again

Sign in again in **Settings → Google Drive sync**. Your notes are safe on the device meanwhile.
This happens if you removed Waraqa's access in your Google account, or if you signed in before
15 December 2026: those sign-ins expire after 7 days, and signing in again once fixes it for good.

## Is it safe to keep private things in Waraqa?

Your notes stay on your devices and in your own Google Drive; no one else runs a server for them.
For extra privacy turn on [end-to-end encryption](sync.md#end-to-end-encryption), or keep a note
[on one device only](sync.md#keep-a-note-on-one-device).

## How do I move to a new computer?

Install Waraqa on the new computer and sign in to sync with the same Google account. Without sync,
use **Settings → Backup → Export backup…** on the old computer and **Import backup…** on the new
one.

## Where are my notes kept?

On Windows, in `%APPDATA%\com.waraqa.app` (paste that into the File Explorer address bar). The
daily backups are in its `backups` folder. **Settings → Backup** shows the exact place.

## I found a bug or have an idea

Please [open an issue on GitHub](https://github.com/aaltatan/waraqa/issues) and say what you did and
what happened.
