---
title: Sync between devices
nav_order: 7
---

# Sync between devices
{: .no_toc }

Keep the same notes on your PC and your phone, through your own Google Drive.
{: .fs-6 .fw-300 }

1. TOC
{:toc}

---

## How it works

Waraqa keeps your notes in a hidden folder in **your own** Google Drive. There's no Waraqa server
and no account to create: each device signs in with the same Google account. Waraqa can only see
its own hidden folder, not your other files.

Each device keeps a full copy of your notes, so everything works offline. Changes go up and come
down by themselves whenever there's a connection.

{: .note }
> The first time, Google may warn that it hasn't verified the app: choose **Advanced → Go to
> Waraqa**. Everything except sync works without signing in.

## Turn it on

On **each** device:

1. Open **Settings → Google Drive sync** and click **Sign in with Google**.
2. Your browser opens. Choose your Google account and allow access.
3. Come back to Waraqa. Your notes start syncing.

![The Google Drive sync section of Settings with the Sign in with Google button](../assets/screenshots/sync-sign-in.jpg)

Settings and note templates your account already has replace the ones on a device that joins it. To
keep a device's own templates, first export a backup there (**Settings → Backup**).

Use the same Google account on every device. To add a new device later, just install Waraqa there
and sign in.

## What syncs and what doesn't

| Syncs to your other devices | Stays on this device |
|---|---|
| Note text, title, color, font and size | Where the note sits on the screen, and its size |
| Groups, tags, pins, archive and trash | Whether it's shown or hidden on the desktop |
| Reminders, templates, the lock and the "has placeholders" mark | Rolled up, always on top, opacity |
| Settings like defaults for new notes | Hotkeys, start with Windows |

So you can arrange your notes differently on each computer.

## When it syncs

- A moment after each change you make.
- Every 10 seconds while Waraqa is open (change it under **Check for changes every**, from 5
  seconds to 5 minutes; a quiet check is tiny).
- Every 3 seconds for two minutes after an edit on any of your devices, so changes follow each other
  quickly. If you chose to check less than once a minute, that stays as it is.
- When you click back into Waraqa after being away.
- Right away with tray menu → **Sync now**. On Android, pull the note list down.
- When you **Quit**: the last edits go up first, which can take a few seconds.

The Notes Manager's sidebar shows when it last synced. "N changes waiting to upload" means the
device couldn't reach Google Drive yet; they go up on their own once it can.

A note made on another device opens on your desktop by itself, without taking the keyboard from what
you're doing, if it belongs to the group you're showing. If it's in another group, it opens when you
show that group or when the note is moved to the one you're showing. When another device changes a note while you aren't using Waraqa, a notification says
which note and where. Turn that off with **Notify me when another device adds or edits a note**.

## Your devices

**Settings → Google Drive sync** lists every device that syncs with your account and when it last
synced (greyed out after 90 days away). Give this device a name, such as "Office PC", so you can
tell them apart.

## When a note was edited in two places

If you change the same note on two devices before they sync, Waraqa keeps both. The note shows a
banner saying on which device and when the other version was written. **Show other version** marks
the lines that differ (**−** only in the current text, **+** only in the other version); pick the one
to keep. The note's version history still has earlier versions.

## Keep a note on one device

In the note's options (`Alt+O`), untick **Sync this note**. The note and its reminder then stay on
this device and never go to Google Drive. If it had already synced, your other devices remove
their copy at their next sync, and nothing they do deletes yours. Tick it again to share it again.

## End-to-end encryption

For extra privacy, **Settings → Google Drive sync → End-to-end encryption** scrambles your notes
with a passphrase before they leave the device, so Google only stores text nobody can read.

1. Choose a passphrase on one device.
2. On each other device, type the same passphrase once. Until then that device says "locked" and
   doesn't sync.

{: .warning }
A forgotten passphrase can't be recovered by anyone. Write it down somewhere safe. Google can still
see how many notes you have, their sizes and when they changed, but not what they say. Copies
uploaded before you turned encryption on are cleared over time, as the usual clean-up runs.

## Sign out

**Settings → Google Drive sync → Sign out** stops syncing on this device. Your notes stay on the
device. You can also remove Waraqa's access in your Google account settings, under third-party
apps.
