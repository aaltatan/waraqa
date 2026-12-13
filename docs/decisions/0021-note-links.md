# 0021 — Links between notes

Status: **accepted** · 2026-12-13

## Context

Notes couldn't point to each other. A link has to survive sync, merging, encryption, backups and
older app versions, and the target's title can change at any time.

## Decision

- A link to a note is an ordinary link in the text with the address `waraqa://note/<note id>`
  (`editor/noteLink.ts`). There is no new field, table or migration.
- Typing `[[`, or **Link to a note…** in the note menu, opens the same finder as `Ctrl+K`
  (`features/notes/LinkPicker.tsx`). With text selected, the menu command links that text;
  otherwise the note's title is inserted.
- The editor handles a click on such a link itself and opens the note. `waraqa://` isn't
  registered with Windows or Android, so these links only work inside Waraqa.
- **Linked from** (the notes that link to this one) searches the saved text for the address when
  the note's options open (`features/notes/Backlinks.tsx`).

## Consequences

- Sync, merge, encryption and backup need no change. Older app versions show the text as a link
  that does nothing.
- The link's text is fixed when it's made: renaming the target doesn't change it, but the link
  still works, because it goes by id.
- A link to a note that is in the trash, deleted, or (on Windows) archived says so instead of
  opening.
- Linked from reads every note's text. That is fast enough for thousands of notes; add a link
  table if it ever isn't.
- Exported Markdown keeps the address, which other apps can't open.
