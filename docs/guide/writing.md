---
title: Writing in a note
nav_order: 4
---

# Writing in a note
{: .no_toc }

Formatting, checklists, Arabic and English, code and tables.
{: .fs-6 .fw-300 }

1. TOC
{:toc}

---

## Formatting

Select some text and use the **formatting bar** at the bottom of the note, or the usual keys:
`Ctrl+B` bold, `Ctrl+I` italic, `Ctrl+U` underline. The bar also has strike, heading, highlight,
text color, alignment (each click moves to the next: start, center, end, justify), bullet and
numbered lists, checklist, link and picture. On Android it also has line spacing.

**Right-click in the text** for Undo, Redo, Cut, Copy, Paste, **Paste as plain text**
(`Ctrl+Shift+V`), Select all, Insert image, Insert date and time, **Search the web** for the selected words,
**Insert symbol ▸** (✓ ✗ → ★ ☐ ☑ and common emoji; `Win+.` opens Windows' emoji panel for
the rest), the common formatting, **Change case ▸** (UPPERCASE, lowercase, Title Case),
**Alignment ▸**, **Line spacing ▸** (1, 1.15, 1.5 or 2), **Clear formatting**,
and fitting the note's height, width or both to its text.

{: .tip }
Alignment follows the paragraph's language: "start" is the right side for Arabic and the left side
for English, so mixed notes line up the way you'd expect.

You can also type a few characters and the note formats them for you:

| Type | You get |
|---|---|
| `- ` or `* ` at the start of a line | a bullet list |
| `1. ` | a numbered list |
| `[] ` | a checklist item |
| `# `, `## ` | a heading |
| `**word**` | **bold** |

**Wrap a word:** select it and type `'`, `"`, `(`, `[`, `{` or `<`. The pair goes around the word
instead of replacing it, and the word stays selected, so you can add another pair. A backtick
(`` ` ``) turns the word into [one-click copy text](#copy-a-word-in-one-click). Add or remove
characters, or turn this off, in **Settings → Writing**.

{: .tip }
Settings → **Formatting bar under notes** chooses when the bar shows: while you type (the
default), always, or never.

## Checklists

Click the checklist button in the formatting bar, or type `[] ` at the start of a line. Click a
box to tick it. The title bar shows how many are done, for example **2/6**, here and on the card
in the Notes Manager.

In **☰ → Checklist ▸**:

- **Checklist ⇄ text** (`Alt+Shift+L`) turns the whole note into a checklist, or back to text.
- **Uncheck all** clears every tick, handy for a shopping list you reuse.
- **Checked to bottom** moves the ticked items below the open ones.

**Tab** indents an item under the one above it (`Shift+Tab` moves it back). Ticking an item also
ticks every item under it, so ticking *Trip* ticks *Tickets* and *Bags* too.

## Arabic and English together

Each paragraph takes its direction from its first letter, so an Arabic line reads right to left
and an English line left to right, in the same note. Checkboxes move to the right side for Arabic
items.

![A pink note with Arabic and English lines and a mixed checklist](../assets/screenshots/desktop.jpg)

## Copy a word in one click

Put backticks around a word, password or command, such as `` `my text` ``. It gets a faint box. Rest
the mouse on it (on Android, tap it) and press **Copy** in the small popup: exactly that text is
copied, without the backticks. This also works in locked notes.

The text stays on the clipboard like any other copy, so a copied password can show up in Windows'
clipboard history (`Win+V`).

## Fill in and copy

<!-- {% raw %} -->

For text you reuse with different details, such as a message to clients, an Excel formula or a piece
of code. Write each detail that changes as a **placeholder**, a name in double braces:

| You write | Good for |
|---|---|
| `Hello {{client}}, your order {{order no}} is ready. Thank you, {{client}}!` | a message |
| `=SUMIFS({{sum column}}, {{criteria column}}, "{{value}}")` | an Excel formula |
| `const {{name}} = await fetch("{{url}}");` | code |

1. Mark the note once: **☰ → Has placeholders** (on Android, **⋮ → Has placeholders**). Other notes
   aren't affected, so double braces in them stay plain text. The mark syncs to your other devices.
   Update Waraqa on all of them first: if one updated later doesn't show the mark, turn it off and
   on again.
2. Click the page icon that now shows at the top of the note, or press `Alt+C`. Select some text
   first to use only that part, so one note can hold many formulas or messages.
3. Fill in the fields. Each name is asked for once, even if it's used in several places, and the
   preview shows the result.
4. Press `Enter` or **Copy**, then paste. **Send to WhatsApp** (on Android, **Share…**) sends it
   directly. The note itself doesn't change.

More about placeholders:

- `{{city=Damascus}}` starts with Damascus filled in; change it when you need to.
- `{{today}}` starts with today's date.
- Names can be in Arabic, such as `{{اسم العميل}}`, and can hold spaces, digits, `_` and `-`.
  `{{Name}}` and `{{name}}` are two different placeholders.
- A field you leave empty keeps its placeholder in the text.
- The result is plain text: bold and colors, bullets and list numbers, and pictures are left out. A
  table row is copied with tabs, so Excel puts its cells in separate columns.
- WhatsApp links can't hold long messages (Arabic is cut after about 300 letters), so on Windows the
  whole message is copied too: paste it if it was cut.

<!-- {% endraw %} -->

## Code blocks

Type three backticks and a language, such as ` ```js ` or ` ```python `, and press `Enter` (or just
` ``` ` to let the note guess the language). The code gets colors like in a code editor. To get back
to normal text, press `Enter` three times at the end of the block, or the down arrow.

## Tables

Type a border line such as `+------+-------+` and press `Enter`: it becomes a table with one column
for each `+---+` piece. `Tab` moves to the next cell and adds a row at the end; `Shift+Tab` goes
back. Drag the edge between two columns to make a column wider or narrower (with a mouse); the
width is saved with the note.

On Windows, right-click a table and open **Table ▸** to:

- insert a row above or below, or a column before or after;
- **Add total row**: a new last row with the sum of every column that has numbers;
- delete the row, the column or the whole table.

Each command has a key, shown next to it in the menu. They work while the cursor is in a table:

| Keys | What it does |
|---|---|
| `Shift+Alt+↑` / `Shift+Alt+↓` | Insert a row above / below |
| `Shift+Alt+←` / `Shift+Alt+→` | Insert a column on the left / right |
| `Ctrl+Shift+T` | Add a total row |
| `Alt+=` | Sum the numbers above |
| `Ctrl+D` / `Ctrl+R` | Copy the cell above / the cell before |
| `Ctrl+Shift+K` | Delete the row |
| `Shift+Alt+K` | Delete the column |
| `Ctrl+Shift+Delete` | Delete the table |

In a list inside a cell, `Shift+Alt+↑`/`↓` and `Ctrl+Shift+K` act on the list item instead of the row.

As in Excel, `Ctrl+D` copies the cell above into the current one and `Ctrl+R` copies the cell before
it (in a right-to-left table, the one on its right). They replace what's in the cell. Drag over
several cells first to copy the first row (or column) of the selection to the rest.

To add up a column, put the cursor in an empty cell under the numbers and press **Σ** in the
formatting bar or `Alt+=` (on Windows also right-click → **Table ▸** → **Sum the numbers above**). As in Word, the total
doesn't change by itself: after editing a number, click in the total and press **Σ** again.
The heading row and cells that aren't just a number (such as `5 kg`) are left out.
Thousands separators, currency signs such as `$` and Arabic digits are fine.

## Pictures

Press the picture button in the formatting bar (on Windows also right-click in the text →
**Insert image…**), or paste a picture or screenshot with `Ctrl+V`, or drop an image file on the
note's text. Then choose:

- **Size:** Small, Medium, Large or Original, by the longest side. A small picture is never enlarged.
- **Quality:** Low, Medium or High. Lower takes less space.

The line under the preview shows the size you'll get. Press **Insert** to add it.

To resize a picture in the note, drag the small white square in its corner (on Android, tap the
picture first to see it). Click a picture and press `Delete` to remove it.

A note holds about 1.5 MB of pictures, because the whole note syncs again after each edit. Photos
lose their hidden details, such as where they were taken, and animated pictures become still ones.

{: .warning }
Update Waraqa on **all** your devices before you add pictures. Version 0.1.19 and older show a note
with a picture as blank, and typing in it there replaces the note.

## Links between notes

Type `[[` in a note and pick another note: its title appears as a link. Click the link to open that
note. You can also select some text and use **☰ → Link to a note…** to turn that text into the link.

The note's options (`Alt+O`) list the notes that link to it, under **Linked from**. Renaming a note
doesn't change the text of links already made to it; they still open it.

## Find and replace

- `Ctrl+F` opens a find bar on the note. Every match is highlighted. `Enter` or `F3` goes to the
  next one, `Shift+Enter` or `Shift+F3` to the previous one, `Esc` closes it.
- `Ctrl+H` adds a Replace box with **Replace** (this match) and **All**.

## Fix a misspelled word (Windows)

Right-click a word with a red underline. The top of the menu shows up to five corrections: click one
to replace the word.

If the word is right (a name, for example), choose **Ignore "…"**. The underline goes away in every
note on this computer; your other devices aren't affected. Changed your mind? Right-click the word
again and choose **Stop ignoring "…"**.

Corrections come from Windows, for the languages in Windows **Settings → Time & language →
Language & region**. If Arabic words get none, add Arabic there with its basic typing feature.

## Undo and redo

The ↶ ↷ buttons at the start of the formatting bar, or `Ctrl+Z` / `Ctrl+Y`, undo and redo changes
to the text.

Changes to the note itself (its color, font, group, title, moving it to the trash…) are undone
with `Ctrl+Z` when the cursor isn't in the text: click the title bar first, or press it in the
Notes Manager.

## Keys for faster editing

These work like in a code editor such as VS Code:

| Keys | What it does |
|---|---|
| `Alt+↑` / `Alt+↓` | Move the line up or down |
| `Shift+Alt+↑` / `Shift+Alt+↓` | Copy the line up or down |
| `Ctrl+Shift+K` | Delete the line |
| `Ctrl+L` | Select the line |
| `Ctrl+Enter` / `Ctrl+Shift+Enter` | New line below / above |
| `Ctrl+]` / `Ctrl+[` | Indent / outdent |
| `Tab` / `Shift+Tab` | Indent / outdent a list item, or add / remove a tab |
| `Ctrl+D` | Select the word; press again to add the next place it appears |
| `Ctrl+D` / `Ctrl+R` in a table | Copy the cell above / the cell before |
| `Alt+click` or `Ctrl+click` | Add another cursor |

With several cursors, typing, `Backspace`, `Delete` and paste happen at every cursor at once.
`Esc` or a plain click goes back to one cursor.
