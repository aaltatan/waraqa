---
title: Backup and history
nav_order: 9
---

# Backup, history and export
{: .no_toc }

Keep copies of your notes, bring notes in from other apps, and go back to earlier versions.
{: .fs-6 .fw-300 }

1. TOC
{:toc}

---

## Automatic backups

Waraqa makes a backup file by itself once a day and keeps the last 7. **Settings → Backup** shows
when the last one was made and in which folder. Untick **Back up automatically** to stop it.

## Make or restore a backup

In **Settings → Backup**:

- **Export backup…** saves all notes, groups, tags, reminders and settings to one `.json` file.
  Keep it on a USB stick or in the cloud.
- **Import backup…** brings notes back from such a file, including the daily automatic ones. It
  adds the notes you don't have and updates older copies; it never deletes anything, and your
  current settings stay as they are.

On Android you choose where the file goes, for example Downloads or Google Drive.

## Bring notes from another app

**Settings → Backup** can also add notes from:

- **Google Keep:** at [takeout.google.com](https://takeout.google.com) choose only **Keep**,
  download and unzip it. Then press **Google Keep…** and select all the `.json` files in the
  `Takeout/Keep` folder (`Ctrl+A`). Titles, text, checklists, colors, pins, archived notes and
  labels (as tags) come along; pictures and Keep's trash don't.
- **Windows Sticky Notes** (Windows only): press the button, and Waraqa reads the notes of the
  Sticky Notes app built into Windows. Text and color come along; formatting doesn't.

Imported notes are added to the Notes Manager (not opened on the desktop). Importing the same
notes twice adds nothing.

## Version history

Waraqa keeps earlier versions of each note's text: one when you start editing after a pause (at
most every 10 minutes), and one for each edit that arrives from another device.

Open them with **☰ → Group, tags, reminder… → Version history**. **Restore** brings a version
back; the text it replaces is kept too, so a restore can be undone. **What changed** shows how a
version differs from the text now: **−** lines were in it, **+** lines were added since. Each device keeps the last 30
versions of each note.

## Export, print and templates

- **☰ → Export ▸** saves a note as **Markdown** (`Alt+Shift+M`) or plain **text** (`Alt+Shift+T`),
  or **prints** it (`Alt+P`).
- **☰ → Save as template** (`Alt+Shift+S`) keeps a note's text, color and font as a starting
  point. **New from template…** next to **+ New note** then starts a note from it. Templates sync
  to your other devices; delete them in **Settings → Templates**.
