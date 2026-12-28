# 0024 — Fill in and copy

Status: **accepted** · 2026-12-27

<!-- {% raw %} -->

## Context

Notes hold general snippets that are reused with different details: Excel formulas, code, messages to
clients. Today the owner copies one, pastes it, then replaces each detail by hand, and it's easy to
miss one.

Goal: ask for each detail once, then copy the finished text. The note itself never changes.

Not goals: conditions, loops or calculations; remembering earlier values; dropdown choices;
highlighting placeholders in the note; copying bold, colors or links.

It would be a failure if the copied text differed from the note in anything but the placeholders:
a formula or a piece of code would break.

## Decision

Chosen by the owner:

- The command works on the **selected text, or the whole note** if nothing is selected.
- It copies **plain text**.
- The same placeholder used in several places is asked for **once**.
- Only notes **marked** for it have placeholders, because other notes can hold double braces of
  their own.

The rest:

### The mark

- **Has placeholders** / **فيها حقول للتعبئة**: an on/off choice in the note's menu, next to **Lock
  note**, on Windows and Android. Off for every note until turned on.
- While it's off, the note behaves as today: braces are plain text, and Fill in and copy isn't
  offered.
- While it's on, an icon shows in the note's title bar (on Android, at the top of the open note).
  Clicking it runs Fill in and copy.
- It syncs, so a note is marked once for all devices. Backups and **Duplicate** keep it.

### Placeholders

| Written | Meaning |
|---|---|
| `{{client}}` | Asks for "client" |
| `{{city=Damascus}}` | Asks for "city", with Damascus already filled in |
| `{{today}}` | Asks for "today", with today's date already filled in (without the invisible direction marks Arabic dates carry) |

- A name is letters of any language, digits, spaces, `_` and `-`. Spaces around it don't count.
- Upper and lower case are different names (`{{Name}}`, `{{name}}`), because they are in code.
- Anything else in double braces is left as it is, such as `style={{ color: "red" }}`.
- If a name has several defaults, the first one counts.
- Values go in exactly as typed. A value that itself contains `{{…}}` isn't filled in again.

### The command

- Name: **Fill in and copy…** / **تعبئة ونسخ…** ("Copy as template" is too close to the existing
  **Save as template**, which makes new notes.)
- Offered only in marked notes.
- Windows: the title bar icon, the note's ☰ menu, the right-click menu in the text, and `Alt+C`.
- Android: the icon at the top of the note, and a button in the note's menu.
- Works in locked notes.

### The form

- One field per placeholder, in the order they appear, with the first one focused.
- A live preview of the final text under the fields.
- **Copy** (also Enter) copies and closes. If copying fails, it says so and stays open. Escape and
  Cancel close without copying.
- **Send to WhatsApp** on Windows, **Share** on Android, using the actions notes already have, with
  the final text only (no note title). WhatsApp links have a length limit that cuts long texts, and
  Arabic reaches it after only about 300 letters, so the button also copies the full text.
- An empty field keeps its placeholder in the text, and the form says how many are still empty.
- With no placeholders, the form says so and shows an example.

### What is copied

- Line breaks and spaces inside a line stay as they are. Empty lines at the very end are dropped, and
  pictures are left out.
- A table row becomes one line with a tab between cells, so Excel puts them in separate columns.
- List bullets, numbers and checkboxes are left out, as in **Export ▸ text** today.

### How it's built

- `features/notes/fill.ts`: finds and fills placeholders. Pure functions, with tests.
- One form component, shown in its own small window on Windows (like Rename, because a note window
  can be too small for it) and in a dialog on Android.
- The Windows form gets its text when it opens and only the permissions it needs. Values are never
  saved, synced or logged.
- Copying reuses `copyText` from `editor/copyCode.ts`. No new dependency.
- The mark is a new note field, `fillIn`, built like `locked`: one database migration, an optional
  synced field that is left out while off, and its own clock for merging.

### Approaches considered

For the mark:

| Approach | Trade-off |
|---|---|
| **An on/off choice on the note** (picked) | Clear, and gives room for a one-click icon; needs a database migration and a synced field |
| A tag with a special name | No migration; renaming or deleting the tag would silently turn it off |
| Another syntax, such as `[[client]]` | No mark needed; other notes and code can hold those too |

For copying:

| Approach | Trade-off |
|---|---|
| **Selection or whole note, plain text** (picked) | Many snippets can share a note, and code stays exact; formatting is lost |
| Whole note only, plain text | Slightly less to build; every snippet needs its own note |
| Formatted and plain text together | Keeps bold and links in Word and email; more work, and may bring the note's styling into Excel |

## Consequences

- Placeholders are ordinary text, so they sync, export and open in older app versions as before.
  Older versions don't show the mark. A device that received the mark before it was updated doesn't
  show it afterwards either (the same as for a lock), until the mark is turned off and on again.
- In a marked note, code that itself uses `{{name}}` (Jinja, Vue) still shows those names as fields.
  Leaving them empty keeps them, and selecting only part of the note avoids them.
- Copied text can show up in Windows' clipboard history, like any other copy.

## Checks

- Automated tests: repeated names, Arabic names, defaults, letter case, braces that aren't
  placeholders, empty values, values containing `$` or `{{…}}`, line breaks, and table rows; the mark
  syncing, merging, and staying off in older notes and backups.
- By hand: paste into Excel, a code editor and WhatsApp on Windows; copy and share on a real Android
  phone; selection and whole note; a locked note.
- Strings in Arabic and English; `docs/user-guide.md`, `docs/guide/writing.md`,
  `docs/guide/desktop-notes.md` and `docs/guide/android.md` updated.

<!-- {% endraw %} -->
