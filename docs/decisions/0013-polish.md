# 0013 — Polish: dark mode, templates, snapping, print, export (phase 8)

Status: **accepted** · 2026-12-04

## Context

Phase 8 asks for dark mode (with dark variants of the note colors), note templates, snapping
note windows to screen edges and to each other, printing, and Markdown export.

## Decision

- **Dark mode** is a synced setting, `theme`: system (default), light or dark. `html.dark`
  swaps Tailwind's white, black and gray theme colors in `index.css`. The UI only uses those
  colors, so no component needed `dark:` classes. Preset note colors get deeper dark variants
  (`colorHex(color, dark)`), with light text picked automatically. Custom colors stay as
  chosen.
- **Templates** are kept in the synced settings as a list: name, body, color and font. Note
  menu → **Save as template**; the manager (and the phone's list header) get a **New from
  template…** menu; Settings → Templates deletes them. They live in settings rather than in a
  new entity type. Downside: if two devices add a template at the same time, one device's list
  wins (noted as a `shortcut:` in `settings.ts`).
- **Duplicate** (note menu) copies the body, look, group and tags. It is a normal new note.
- **Snapping** (Windows): while a note is dragged, it sticks to a screen edge (the work area, so
  not under the taskbar) or against another open note's side, when it's within 12 px. Updated
  after release 0.1.2: the first version snapped 300 ms after the drop and asked every window for
  its position over IPC, which took seconds with hundreds of notes open. Now `src-tauri/src/snap.rs`
  subclasses each note window and adjusts the rectangle in Windows' `WM_MOVING` message, like
  Simple Sticky Notes. The rectangle Windows proposes starts from the last snapped place, so the
  note's place is worked out from the mouse's way since the drag began (`WM_ENTERSIZEMOVE`);
  otherwise a slow drag could never pull a note free. The few Win32 functions are declared by hand rather than adding a crate.
- **Print** (Windows, note menu) prints the note window's own page; the title bar and
  formatting bar are hidden for print. Android's WebView can't print, so the button isn't there.
- **Export** (note menu): **Markdown** (`features/notes/markdown.ts`: headings, bold, italic,
  strike, code, links, lists, checklists, quotes) or **plain text**, saved where you pick.
  Note windows got `dialog:allow-save` and `fs:allow-write-text-file`.

## Consequences

- No new dependencies, no database migration: `theme` and `templates` are new fields of the
  synced settings and default to "system" and an empty list.
- Markdown export doesn't escape characters like `*` or `#` in the text (a `shortcut:` in
  `markdown.ts`), and underline, highlight and text colors have no Markdown form, so they're
  dropped.
- Backlog left for later: images/attachments, Android home-screen widget and share target
  (native Kotlin), word count.
