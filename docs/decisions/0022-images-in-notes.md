# 0022 — Images in notes

Status: **accepted** · 2026-12-15

## Context

Notes could only hold text. Images need storage that works with sync, merging, encryption, backups
and version history. Two ways: put the picture inside the note's body, or sync each picture as its
own item that notes point to.

## Decision

- A picture is an `image` block in the note's body (`editor/image.ts`) with the picture itself as a
  WebP **data URL**, its file name and the width it's shown at. There is no new field, table,
  migration or file type in Google Drive.
- It's made smaller before it goes in: `features/notes/ImageDialog.tsx` asks for a size (longest
  side 640, 1024 or 1600 px, or the original) and a quality. Re-drawing it also removes the photo's
  metadata, such as where it was taken.
- A note holds at most about 1.5 MB of images, because every edit sends the whole body again.
- Only pictures stored in the note are shown. One that points to a website (in a pasted page or an
  imported backup) isn't loaded, so nobody can see when a note is opened.
- The editor's plain text has `🖼 file name` in place of the picture, so a note with only a picture
  doesn't count as empty in previews and version history.
- The resize handle is our own: TipTap's (3.35) never saves a resize done by touch.

## Consequences

- Sync, merge, encryption, backup, history and duplicate need no change.
- **Versions up to 0.1.19 can't read a note with a picture: they show it blank, and typing there
  replaces the note.** Update every device before adding pictures.
- `notes.db` grows: each of the 30 kept versions of a note has its own copy of the pictures.
- The limit is checked when a picture is inserted, not when notes are merged or a picture inside a
  note is copied and pasted.
- If people want many or large pictures, move them to their own synced items and keep only an id in
  the body.
