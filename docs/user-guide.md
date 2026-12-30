---
title: Full reference
nav_order: 12
---

# Full reference

Every feature on one page, in short. For step-by-step help with pictures, start with
[Getting started](guide/getting-started.md). To get the app, see [Download and install](index.md#download-and-install).

## Using the app (Windows)

- **Notes Manager** opens at start. Closing it hides it to the tray icon by the clock; click
  the icon (or press `Ctrl+Alt+M`) to bring it back. **Double-click** the icon for a new note.
  **Quit** is in the tray menu. Right-click Waraqa's **taskbar** icon (or its pinned icon) for
  **New note** and **Find a note**, also when Waraqa isn't running yet.
- **New note:** `Ctrl+Alt+N`, the tray menu, or **+ New note** in the manager (inside a group, the
  note goes into that group). A new note is ready for typing straight away.
- **New note from the clipboard:** copy some text anywhere (`Ctrl+C`), then press `Ctrl+Alt+V`
  (or tray → **New note from clipboard**): it becomes a new note (give it a title with Rename).
- **Find a note:** `Ctrl+Alt+K` from anywhere (or `Ctrl+K` in the manager, or the search button
  on Android) opens a box: type, use the arrow keys, press Enter to open the note. Write `!word`
  to leave out notes with that word. The list next to the box picks how words match:
  - **Keywords:** every word, in any order, even inside a word.
  - **As typed:** the whole text as one phrase.
  - **Whole words:** each word only as a whole word (`ali` finds "Ali", not "Alia").
  - **Close spelling:** also words spelt a little differently (`mohamad` finds "Mohammad").
  - **Starts with:** a title or line that starts with the text.
  - **Exact line:** a title or line that is exactly the text.
  - **Closest first:** similar letters, the closest notes at the top.
- **Move** a note by dragging its title bar, **resize** by dragging its border. While you drag, it sticks to a
  screen edge or lines up beside, above or below another note once it comes within a few pixels
  (keep dragging to pull it free). Resizing works the same way: the edge you drag snaps to the
  screen edge or lines up with another note's edge. **Double-click** the title bar to roll it up to
  just the title, and again to unroll.
- **Note commands:** right-click the title bar (or click **☰**). The menu is in groups, and the
  rarer commands sit in submenus: **Checklist ▸**, **Window ▸** and **Export ▸**. They use
  `Alt` so they don't clash with Windows' `Ctrl` shortcuts, and each shortcut works while the note
  is focused, submenu or not:
  - **Find** `Ctrl+F`, **Replace** `Ctrl+H`, **Insert date and time** `Alt+Shift+D`
  - **Rename** `F2`, **Group, tags, reminder…** `Alt+O` (also opacity and version history),
    **Pin** `Alt+Shift+P`, **Lock** `Alt+L`, **Has placeholders**, **Fill in and copy…** `Alt+C` (in
    notes marked that way), **Checklist ▸** (**Checklist ⇄ text** `Alt+Shift+L`, **Uncheck all**, **Checked to bottom**)
  - **Color ▸**, **Font ▸**, **Size ▸**, **Paper ▸**: the note's look (the current one is ticked)
  - **Window ▸** (**Always on top** `Alt+T`, **Roll up**, **Fit height to text** `Alt+Shift+F`,
    **Fit width to text** `Alt+Shift+W`, **Fit width and height to text** `Alt+Shift+Z`,
    **Minimize to a dot** `Alt+M`, **Hide other notes** `Alt+F3`, **Locate in Notes Manager**),
    **Duplicate** `Alt+D`, **Save as template** `Alt+Shift+S`, **Note info** `Alt+I`,
    **Export ▸** (**Markdown** `Alt+Shift+M`, **text** `Alt+Shift+T`, **Copy as Markdown**
    `Alt+Shift+C`, **Print** `Alt+P`, **Send by email**, **Send to WhatsApp**: opens your mail
    app or WhatsApp with the note's text filled in; very long notes are cut)
  - **Archive** `Alt+Shift+A`, **Move to trash** `Alt+Shift+Delete`

  The menu is a regular Windows menu, so it can reach outside a small note. Each command has an
  icon (the same goes for the right-click text menu and the tray menu); in Color, Font, Size and
  Paper a tick marks the current choice instead.
- **Rename** (`F2`) and **Note info** (`Alt+I`) open in the middle of the screen, not squeezed
  into the note.
- **Lock** a note (note menu, `Alt+L`) so nothing in it can be changed by accident: typing,
  formatting and the formatting bar are off, and a 🔒 shows in the title bar (click it to unlock).
  The lock syncs, so the note is locked on your other devices too.
<!-- {% raw %} -->
- **Fill in and copy** (`Alt+C`): write details that change as `{{client}}` or `{{city=Damascus}}`,
  and turn on **Has placeholders** in the note menu. The command then asks for each one once and
  copies the selected text, or the whole note, with your answers filled in, as plain text. The note
  doesn't change. `{{today}}` starts with today's date. The mark syncs, and shows as a page icon in
  the title bar (click it to start). See [Fill in and copy](guide/writing.md#fill-in-and-copy).
<!-- {% endraw %} -->
- **Fit height to text** (`Alt+Shift+F`) makes the note exactly as tall as its text, so nothing
  scrolls and there's no empty space below. **Fit width to text** (`Alt+Shift+W`) makes it as wide
  as its longest line (at most 60% of the screen), and **Fit width and height to text**
  (`Alt+Shift+Z`) does both. They're in the note menu's **Window ▸** and when you right-click in
  the text. Or **double-click a border** of the note: left or right fits the width, top or bottom
  the height, a corner both. **Hide other notes** (`Alt+F3`) leaves only this note on
  the desktop; `Ctrl+Alt+S` or tray → **Show all notes** brings the others back.
- **Minimize to a dot** (`Alt+M`) shrinks a note to a small round dot of its color, out of the way
  but still on the desktop. Drag the dot to move it; **double-click** it (or right-click it for the
  note menu) to open the note again. A dot stays a dot after a restart.
- **Locate in Notes Manager** (note menu → **Window ▸**) opens the manager, clears its search and
  filters, and scrolls to the note's card, which is outlined for a moment.
- **Paper:** note menu → **Paper ▸** (or **Group, tags, reminder…**) puts **dots**, **lines** or a
  **grid** behind the text, drawn faintly in the text color, or plain paper. It syncs like the
  note's color and shows on its card too.
- **Copy as Markdown** (`Alt+Shift+C`, note menu → **Export ▸**) puts the note on the clipboard as
  Markdown, with its title as a heading, ready to paste into another app.
- **Note info** (`Alt+I`) shows when the note was created and last edited, how many words and
  characters it has, its group, and which device its last synced change came from.
- **Right-click in the text** for Undo, Redo, Cut, Copy, Paste, **Paste as plain text**
  (`Ctrl+Shift+V`, drops the formatting of what you copied), Select all, **Insert date and time**,
  **Search the web** for the selected words (opens your browser), **Insert symbol ▸** (✓ ✗ → ★ ♥ ⚠ ☐ ☑
  and common emoji; Windows' own emoji panel, `Win+.`, has the rest), and Bold, Italic, Underline,
  Strike, Highlight, **Change case ▸** (UPPERCASE, lowercase or Title Case, for the selected text;
  formatting stays), **Alignment ▸**, **Line spacing ▸** and **Clear formatting**, and the three
  **Fit … to text** commands. In a locked note it only has Copy, Select all, Search and Fit.
- **Spelling (Windows):** right-click a misspelled word (red underline) for up to five corrections at the top of
  the menu; click one to replace the word. **Ignore "…"** removes the underline from that word in every
  note on this computer, and right-clicking it again offers **Stop ignoring "…"**. Corrections come from
  Windows itself, for the languages in Windows Settings → Time & language → Language & region. If
  Arabic words get none, add Arabic there with its basic typing feature.
- **Alignment and line spacing** work per paragraph (or on every paragraph you select).
  Alignment is *start*, *center*, *end* or *justify*: start means the side the paragraph's
  language starts on, so an Arabic paragraph aligned to start sits on the right and an English one
  on the left. Line spacing is 1, 1.15, 1.5 (the default) or 2. On Windows they're in the
  right-click text menu; the formatting bar's alignment button (on both Windows and Android) steps
  through the four alignments, and on Android the bar also has a line-spacing box. Both sync with
  the note. An older copy of Waraqa shows such paragraphs with the default look, and drops the
  setting if you edit that paragraph there.
- **Editing keys like VS Code** (inside a note): `Alt+↑`/`Alt+↓` move the line, `Shift+Alt+↑`/`Shift+Alt+↓`
  duplicate it, `Ctrl+Shift+K` deletes it, `Ctrl+L` selects it, `Ctrl+Enter` / `Ctrl+Shift+Enter` start
  a new line below / above, `Ctrl+]` / `Ctrl+[` indent / outdent. `Ctrl+D` selects the word at the
  cursor, and each press adds the next place it appears to the selection (in a table it copies the
  cell above instead, see **Tables** below). In a list, a "line" is the whole list item. In a table,
  `Shift+Alt+↑`/`Shift+Alt+↓` and `Ctrl+Shift+K` work on the row instead, see **Tables** below.
- **Multiple cursors:** after `Ctrl+D`, or after **Alt+click** (or **Ctrl+click**) in several places,
  typing, `Backspace`, `Delete` and paste happen at every cursor at once (one `Ctrl+Z` undoes it).
  `Esc`, a plain click or an arrow key goes back to one cursor; `Enter` and `Tab` do too, then act
  as usual.
- **Find and replace:** `Ctrl+F` opens a find bar on the note (it starts with the selected text).
  Every match is highlighted; `Enter` or `F3` goes to the next one, `Shift+Enter` or `Shift+F3` to the
  previous one, `Esc` closes. `Ctrl+H` adds a Replace box with **Replace** (this match) and **All**.
- **Title:** a note's title is what you set with **Rename** (`F2`); it no longer comes from the first
  line. Notes without one show "Untitled".
- Title bar buttons: **☰** opens the note's commands and **✕** closes it. Closing only takes it off
  the desktop; the note stays in the manager. Hold the mouse over the note to see two more:
  **pin** keeps the note above other windows, and **⌃** rolls it up. While they're on (pinned, or
  rolled up) they stay visible.
- Each note has a soft shadow, so it stands out from the desktop. Notes still line up edge to edge
  when you drag them together.
- The formatting bar at the bottom of a focused note has bold, italic, underline, strike,
  heading, highlight, text color, lists, checklist, link and picture, then the note's own look: the color
  dot (note color, from 8 presets, 16 stronger and deeper shades or any custom color, and text
  color; rest the mouse on a color to preview it on the note), font
  and size. Settings → **Formatting bar under notes** chooses
  when it shows: while you type in the note (the default), always, or never (then use the
  right-click menu in the text for formatting, and the note menu's **Color ▸**, **Font ▸** and
  **Size ▸** for its look).
- **Checklists:** a note with a checklist shows how many items are done (for example **3/7**)
  next to its title, on the desktop and in the Notes Manager. In the note's commands (right-click
  the title bar; on Android the note's ☰ menu), **Uncheck all** clears every tick (handy for a
  list you reuse) and **Checked to bottom** moves the ticked items below the open ones.
  Checking an item also checks every item indented under it (unchecking unchecks them), so ticking
  "Trip" ticks "Tickets" and "Bags" too. **Tab** indents an item under the one above it,
  **Shift+Tab** moves it back out.
- **Tab** indents: it adds a tab in text, indents a list item, and moves to the next cell in a
  table. **Shift+Tab** undoes it: it removes a tab (the one before the cursor, else the one at the
  start of the line), outdents a list item, or goes back a cell. Neither jumps out of the note.
- **Copy a word:** put backticks around a word, password or command, such as `` `my text` ``. It
  gets a faint box. Rest the mouse on it (on Android, tap it) and press **Copy** in the small popup
  to copy exactly that text, without the backticks. It also works in locked notes. The text stays on
  the clipboard, so a copied password can show up in Windows' clipboard history (`Win+V`).
- **Wrap selected text:** select a word and type `'`, `"`, `(`, `[`, `{` or `<`: the pair goes around
  the word instead of replacing it, and the word stays selected. A backtick makes it inline code, as
  in **Copy a word** above. With several selections (`Ctrl+D`), each one is wrapped. Settings →
  **Writing** adds or removes characters, or turns this off.
- **Code blocks:** type three backticks and a language, such as ` ```js ` or ` ```python `, then
  press Enter (or just ` ``` ` to let the app guess the language). The code is colored like in a
  code editor. Press Enter three times at the end of the block, or the down arrow, to get back to
  normal text. Exporting as Markdown keeps the language.
- **Tables:** type a border line such as `+------+-------+` and press Enter: it becomes a table
  with one column per `+---+` piece (here two). **Tab** moves to the next cell and adds a row
  at the end. On Windows, right-click a table → **Table ▸** to insert or delete rows and columns,
  add a total row, or delete the table. The menu shows each command's key: **Shift+Alt+↑/↓** insert
  a row above / below, **Shift+Alt+←/→** a column on the left / right, **Ctrl+Shift+T** adds a total
  row, **Alt+=** sums the numbers above, **Ctrl+Shift+K** deletes the row, **Shift+Alt+K** the column
  and **Ctrl+Shift+Delete** the table (in a list inside a cell, the row keys act on the list item).
  **Ctrl+D** copies the cell above into the current one and
  **Ctrl+R** the cell before it (in a right-to-left table, the one on its right), replacing what's
  there; with several cells selected they copy the selection's first row or column to the rest.
  Drag a column's edge (with a mouse) to resize it; the width is saved and syncs
  with the note. To add up a column, put the cursor in an empty cell under the numbers and press
  **Σ** in the formatting bar (on Windows also right-click → **Table ▸** → **Sum the numbers above**). After
  editing a number, press **Σ** in the total again. The heading row and cells that aren't just a
  number are left out.
- **Fonts:** besides the Windows fonts, the font list has **JetBrains Mono** and **MesloLGM Nerd
  Font**, which come with the app, so they look the same on Android. JetBrains Mono is the
  default for new notes; updating to this version also switched every existing note and
  template to it (pick another font per note in its formatting bar, or the default in Settings).
- Each note has a thin border, so notes of the same color stay apart side by side.
- **Groups:** click **+** next to **Groups** in the manager's sidebar to create one; right-click a
  group to **Rename** or **Delete** it. Put notes in them. Clicking a group in the manager's
  sidebar also makes it the group on the desktop (marked with an eye): its notes show, other
  groups' notes leave the desktop. **All notes** in the sidebar only lists every note; it doesn't
  open any on the desktop. To put every group back on the desktop, use Tray → Show group → All
  notes. To move a note to another group, drag its card onto that group (or onto **No group**)
  in the sidebar, or pick it in the note menu. A card shows its group as a small label at the top.
- **Show / hide all:** `Ctrl+Alt+S` hides every note on the desktop while you're working
  in one. Otherwise it puts all the notes of the group shown on the desktop there, in front of
  other apps (every note, if that's **All notes**), including ones you closed with ✕. With hundreds
  of notes that's hundreds of windows, so working one group at a time is lighter. Notes that open
  together like this (also when Waraqa starts) don't take the keyboard from the app you're in.
- **Next note:** `Ctrl+Alt+G` puts the keyboard in the next note on the desktop (in the order the
  notes were made, back to the first after the last). When no note has focus it starts with the
  first one. Hidden notes are skipped.
- **Trash and deleting:** **Move to trash** (right-click a card, or the note menu) is always safe: the note waits in **Trash**, where the ↺ icon restores it. Anything that can't be
  undone (**Delete forever**, **Empty trash**, deleting a group, tag or template, signing out)
  first opens a box that says exactly what will happen; nothing is deleted until you press its
  red button. Esc or **Cancel** backs out. With sync on, a note you deleted forever comes back
  (in the trash) if another device changed it after you deleted it, so that change isn't lost.
- **Undo / redo:** the ↶ ↷ buttons at the start of the formatting bar (or `Ctrl+Z` / `Ctrl+Y`
  while typing) undo and redo changes to the text. Changes to the note itself (color, font, size,
  group, pin, title, moving to the trash or archive, a new or duplicated note) are undone with
  `Ctrl+Z` / `Ctrl+Y` (or `Ctrl+Shift+Z`) when the cursor isn't in the text: click the title bar
  first, or press them in the Notes Manager. Undoing a new note moves it to the trash. After
  moving a card to the trash or archive, the Notes Manager also shows an **Undo** button for a
  few seconds. Each window remembers its own changes until it closes; **Delete forever** can't be undone.
- **Note cards:** right-click a card for **Show on desktop**, **Pin**, **Duplicate**, **Archive**
  and **Move to trash**, without opening the note. In Archive and Trash the menu has
  **Unarchive**, **Restore** and **Delete forever**. Buttons on cards are icons; hold the mouse
  over one to see what it does.
- **Select several cards:** `Ctrl`+click cards to select them, `Shift`+click to select every card
  between the last one clicked and this one, or `Ctrl+A` for all the cards shown. In Archive and
  Trash a plain click selects too. While cards are selected, a click selects or unselects. The bar
  above the cards (its **⋮**), or a right-click on a selected card, acts on all of them: **Pin**,
  **Move to group**, **Merge into one note**, **Archive** and **Move to trash** (in Archive: **Move out of archive**; in
  Trash: **Restore** and **Delete forever**). `Esc` or **✕** ends the selection. `Ctrl+Z` or
  **Undo** brings back the whole batch.
- **Merge notes:** select two or more cards, then **Merge into one note**. The first card (in the
  order shown) keeps its text and gets each other note's title (in bold) and text below a line;
  the others go to the trash. **Undo** splits them again. Tags and reminders of the merged notes
  stay with them in the trash.
- **List view:** the button after the sort order switches the cards to a compact list, one row
  per note (title, first line, group, date), and back. Selecting, right-click and dragging onto a
  group work the same way.
- **New note:** `Ctrl+N` in the manager makes a note in the group that is open.
- **Find notes:** `Ctrl+F` jumps to the box above the cards, which searches titles and text as you
  type (Arabic too: أحمد finds احمد, حليب finds والحليب). Next to it: filter by tag, color or
  "with reminder", and the sort order (last edited, created, title, color, or your own). **Clear**
  removes the search and filters. Pinned notes always come first.
- **Your own order:** choose **My order (drag)** as the sort order, then drag a card onto another
  one to put it in that place (or right-click a card → **Move up** / **Move down**). It works while
  no search or filter is on. New notes start at the top, and the order syncs to your other devices.
- **Reminders** in the sidebar lists every note with a reminder by date, under **Overdue**,
  **Today**, **Tomorrow** and **Later**. Click one to open its note. Archived notes aren't listed.
- **Tags, pin, archive:** in the note menu. Type a tag name and press Enter to add it; click a tag
  to take it off. **Archive** takes a note off the desktop and out of the list; find it under
  **Archive** in the manager. Rename or delete tags in Settings → Tags.
- **Backup:** Settings → Backup → **Export backup…** saves everything to one `.json` file;
  **Import backup…** brings notes back from one (it adds and updates, never deletes; your current
  settings stay as they are). Waraqa also makes a backup by itself once a day and keeps the last
  7 (Settings → Backup shows when and where; untick **Back up automatically** to stop it). To
  restore one, use **Import backup…** and pick it from that folder.
- **Bring notes from another app** (Settings → Backup). The notes are added as new notes in the
  Notes Manager (not opened on the desktop); importing the same notes again adds nothing.
  - **Google Keep:** at [takeout.google.com](https://takeout.google.com) choose only **Keep**,
    download and unzip it, then press **Google Keep…** and select all the `.json` files in the
    `Takeout/Keep` folder (`Ctrl+A`). Title, text, checklists, color, pinned, archived and labels
    (as tags) come along; notes in Keep's trash and pictures don't.
  - **Windows Sticky Notes** (Windows only): press the button; Waraqa reads the notes of the
    Sticky Notes app built into Windows on this computer. Text and color come along; formatting
    such as bold doesn't.
- **Version history:** note menu → **Version history** lists earlier versions of the text (one
  is kept when you start editing after a pause, at most every 10 minutes, and for edits that
  arrive from your other devices). **Restore** brings one back; the text it replaces is kept
  too, so a restore can be undone. **What changed** compares a version with the text now, line by
  line: **−** lines were in that version, **+** lines were added since. Each device keeps the last
  30 versions per note.
- **Pictures:** the picture button in the formatting bar, or right-click in the text →
  **Insert image…**; pasting a picture or dropping an image file on the text works too. Choose a
  **Size** and a **Quality** (the resulting size is shown), then **Insert**. Drag the white square
  in the picture's corner to resize it. A note holds about 1.5 MB of pictures. Update Waraqa on all
  your devices first: version 0.1.19 and older show a note with a picture as blank, and typing in
  it there replaces the note.
- **Links between notes:** type `[[` in a note (or note menu → **Link to a note…**) and pick a
  note: its title is inserted as a link. With some text selected, the menu command turns that text
  into the link. Click the link to open the note. A note's options (`Alt+O`) list the notes that
  link to it under **Linked from**. Renaming a note doesn't change links already made to it; they
  still work.
- **Reminders:** note menu → Reminder. When it's due the note pops up with a banner and Windows
  shows a notification with a sound (Settings → This computer → **Reminder sound**: Reminder,
  Windows default, Alarm, Ringing, Silent, or **Sound file (.wav)…** to play your own WAV file). In the banner, **Snooze…** waits 5, 10 or 30 minutes, 1 hour, or until 9:00
  tomorrow; **Done** closes it. Repeating reminders move to the next date when
  you press Done.
- **Templates:** note menu → **Save as template**. Then **New from template…** next to
  **+ New note** in the manager starts a note with that text, color and font. Delete templates
  in Settings → Templates. Templates sync to your other devices.
- **Settings** (manager or tray): language (English/العربية), theme (same as Windows, light or
  dark), **note colors** (Standard, Pastel for softer colors, or Bright for stronger ones; in light
  mode, for every note), **accent color** (main buttons and the ring around selected notes:
  black and white, or a color), rounded or square note corners, defaults for new notes, which
  characters wrap selected text, start with
  Windows, fade unfocused notes, **shadow under notes**, whether the pin and roll-up buttons show
  only when the mouse is over a note, whether the note title always shows (or only under the
  mouse), when the formatting bar shows, Google Drive sync and the
  global hotkeys.
- **Sync:** Settings → Google Drive sync → **Sign in with Google**. Your browser opens; sign in
  and come back. Notes then sync shortly after each edit, when you click into the manager or a
  note after being away (tray → **Sync now** to do it at once), and every 10 seconds otherwise.
  Change that under **Check for changes every** (5 seconds to 5 minutes). For two minutes after an
  edit, on this device or another, it checks every 3 seconds, unless you chose more than a minute.
  A quiet check is one tiny request, so even 5 seconds costs little data or battery. A note created on another
  device opens on your desktop by itself, without taking the keyboard, if it belongs to the group
  you're showing (otherwise when you show its group, or when it's moved to the one shown). When
  another device adds or edits a note and you aren't using Waraqa, a notification says which
  note and on which device. Turn it off with **Notify me when another device adds or edits a
  note**. On Android it shows when the app is in the background, and even when it's closed: the
  phone syncs about every 15 minutes (Android doesn't allow more often) while it has a network, and
  the widget then shows the changes. Tap the notification to open the note.
  **Quit** from the tray sends your last edits first, which can take a few seconds. On Android
  the app also syncs as you leave it. The manager's sidebar shows when it last synced. Where notes
  sit on this screen stays on this computer. If a note was edited on two devices at the same
  time, it shows a banner saying on which device and when the other version was written. **Show
  other version** marks the lines that differ; then pick one. Either choice clears the banner and drops the version you didn't keep
  (the note's version history still has earlier versions).
- **Keep a note on this device only:** in the note's **☰** menu, untick **Sync this note**. The
  note and its reminder then stay on this device and never go to Google Drive. If it had already
  synced, your other devices remove their copy at their next sync (the copies kept in Google
  Drive's hidden folder are cleared as its usual clean-up runs, within about 90 days). Nothing the
  other devices do deletes your copy. Tick it
  again to send it to your other devices again. The switch is per device, and backups keep it.
- **Settings and templates** your account already has replace the ones on a device that joins it. To
  keep a device's own templates, first export a backup there (Settings → Backup).
- **Devices:** the same section lists every device that syncs with your account and when each
  last synced (greyed out after 90 days away). Give this device a name there, such as "Office
  PC", so you can tell your devices apart. "N changes waiting to upload" means this device
  couldn't reach Google Drive yet; they go up on their own once it can.
- **Encryption (optional):** Settings → Google Drive sync → End-to-end encryption: choose a
  passphrase, and Google Drive only gets scrambled notes. On each other device, type the same
  passphrase once (until then it shows "locked" and doesn't sync). A forgotten passphrase can't
  be recovered. What Google can still see: [ADR 0012](decisions/0012-e2ee.md).

## Using the app (Android 7.0 or newer)

- Your notes show as colored cards. Tap one to edit it; **+** makes a new note.
- **⋮** on a card opens the same menu as a right-click on the desktop: **Open**, **Pin**,
  **Duplicate**, **Archive** and **Move to trash** (in the Archive: **Unarchive**; in the Trash:
  **Restore** and **Delete forever**).
- **Select several notes:** touch and hold a card, then tap more cards (tap again to unselect, or
  **Select all**). **⋮** in the top bar acts on all of them at once: **Pin**, **Move to group**,
  **Merge into one note** (as on Windows), **Archive** and **Move to trash** (in the Archive: **Move out of archive**; in the Trash:
  **Restore** and **Delete forever**). **✕** or the back button ends the selection. **Undo** after
  trashing or archiving brings back the whole batch.
- **☰** opens the menu: all notes, notes without a group, your groups, **+ New group**,
  **Reminders** (by date, as on Windows), Trash and Settings (sign in with Google there to sync).
- **Sync now:** pull the note list down from the top; a spinner turns until the sync is done.
  Without internet the menu says it can't reach Google Drive and tries again by itself.
- In a note, tap the title to rename it. **⋮** at the top has group, tags, reminder, pin,
  **lock** (the note can't be changed until you unlock it, also with the 🔒 at the top), **has
  placeholders** and **fill in and copy** (as on Windows, with **Share…** next to Copy), **insert
  date and time**, **note info** (dates, word count, group), **paper** (dots, lines or grid),
  **Share…** (sends the note's text to any app through Android's share menu: messages, email,
  another notes app), archive, checklist, duplicate, save as template, export as Markdown or
  text, trash and version history. Color, text color, font and size are in the formatting bar under the note; swipe it
  sideways to see all the buttons.
  Once you have templates, **New from template…** sits at the top of the note list.
- **Undo / redo:** the ↶ ↷ buttons at the start of the formatting bar undo and redo changes to
  the text. After moving a note to the trash or archive, an **Undo** button shows at the bottom
  for a few seconds and brings it back.
- **Share to Waraqa:** in another app (browser, messages, …) choose **Share → Waraqa**: the
  shared text becomes a new note and opens for editing. A **picture** works too, one at a time: choose
  its size and quality, then **Insert** makes a new note with it (and any text that came along).
  **Cancel** makes no note.
- **Home-screen widget** (the phone's version of the desktop's floating notes): touch and hold an
  empty spot on the home screen → **Widgets** → **Waraqa**, and drag it where you want it.
  It shows the notes of the group you last had open in the app (from **☰**; "all notes" and
  "notes without a group" both show all of them), as a stack of cards. Swipe the top card down for
  the next note or up for the previous one, and tap a card to open it for editing. (Widgets can't be
  swiped sideways: the home screen uses that to change pages.) The small number at the bottom
  says which note you're on, such as 3 / 12, and the badge in the top corner names the group (or
  says **All notes**). **+** in the corner makes a new note in that group. The widget catches up with your changes when you leave the app, and with other devices' changes about every 15 minutes while the app is closed.
- **Commands on the app icon:** touch and hold the Waraqa icon for **New note** (in the group you
  last had open), **Find a note** and **Reminders**. Drag one to the home screen to keep it as its
  own icon. They show up after you've opened the app once, in the phone's language.
- **Pictures** work as on Windows: use the picture button in the formatting bar. Tap a picture to
  see the white square in its corner, and drag that to resize it.
- **Links between notes** work as on Windows: type `[[`, or note **⋮** → **Link to a note…**, and
  tap a link to open its note.
- **Your own order:** with the sort order **My order (drag)**, use a card's **⋮** → **Move up** or
  **Move down** (dragging is only on Windows).
- The **search** button at the top finds a note, as `Ctrl+Alt+K` does on Windows.
- Settings → Theme switches dark mode (or follows the phone's setting).
- Search sits above the cards; the button next to it opens the tag, color and reminder filters and
  the sort order (a dot on it means a filter is on). **☰** → **Archive** shows archived
  notes; Settings has Tags and Backup (you choose where the file goes, e.g. Downloads or Drive).
- **Reminders** ring as a phone notification even when the app is closed; tap it to open the
  note, then **Snooze…** (5, 10 or 30 minutes, 1 hour, or 9:00 tomorrow) or **Done**. The app asks you to allow notifications after you sign in, or with the first reminder.
  Done (or Snooze) on one device also clears the reminder on your other devices once they sync.
  The phone learns about reminders when the app is open: open it once after adding, changing or finishing
  one on another device, or a new one won't ring there and a finished one still can.
- The phone's back button closes the note, the menu or the page you're on.
- Get it from [Download and install](index.md#download-and-install), or build it yourself with [Build the Android app](install-android.md).

