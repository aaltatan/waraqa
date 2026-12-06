---
title: User guide
nav_order: 2
---

# User guide

How to use Waraqa once it's installed. To get it, see [Download and install](index.md#download-and-install).

## Using the app (Windows)

- **Notes Manager** opens at start. Closing it hides it to the tray icon by the clock; click
  the icon (or press `Ctrl+Alt+M`) to bring it back. **Quit** is in the tray menu.
- **New note:** `Ctrl+Alt+N`, the tray menu, or **+ New note** in the manager (inside a group, the
  note goes into that group). A new note is ready for typing straight away.
- **New note from the clipboard:** copy some text anywhere (`Ctrl+C`), then press `Ctrl+Alt+V`
  (or tray → **New note from clipboard**): it becomes a new note, its first line the title.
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
- **Move** a note by dragging its title bar, **resize** from its edges. While you drag, it sticks to a
  screen edge or lines up beside, above or below another note once it comes within a few pixels
  (keep dragging to pull it free). Resizing works the same way: the edge you drag snaps to the
  screen edge or lines up with another note's edge. **Double-click** the title bar to roll it up to
  just the title, and again to unroll.
- Title bar buttons: **☰** note menu (color, text color, font, size, opacity, group, reminder,
  checklist, duplicate, save as template, export as Markdown or text, print, trash), **pin** keeps the note above other windows, **✕** closes it. Closing only
  takes it off the desktop; the note stays in the manager.
- The formatting bar at the bottom of a focused note has bold, italic, underline, strike,
  heading, highlight, text color, lists, checklist and link.
- **Checklists:** a note with a checklist shows how many items are done (for example **3/7**)
  next to its title, on the desktop and in the Notes Manager. In the note's menu, **Uncheck all**
  clears every tick (handy for a list you reuse) and **Checked to bottom** moves the ticked items
  below the open ones.
- **Tables:** type a border line such as `+------+-------+` and press Enter: it becomes a table
  with one column per `+---+` piece (here two). **Tab** moves to the next cell and adds a row
  at the end.
- **Fonts:** besides the Windows fonts, the font list has **JetBrains Mono** and **MesloLGM Nerd
  Font**, which come with the app, so they look the same on Android. JetBrains Mono is the
  default for new notes; updating to this version also switched every existing note and
  template to it (pick another font per note in **☰**, or the default in Settings).
- Each note has a thin border, so notes of the same color stay apart side by side.
- **Groups:** right-click the manager's sidebar and pick **New group** to create one; right-click a
  group to **Rename** or **Delete** it. Put notes in them. Clicking a group in the manager's
  sidebar also makes it the group on the desktop (marked with an eye): its notes show, other
  groups' notes leave the desktop. **All notes** in the sidebar only lists every note; it doesn't
  open any on the desktop. To put every group back on the desktop, use Tray → Show group → All
  notes. To move a note to another group, drag its card onto that group (or onto **No group**)
  in the sidebar, or pick it in the note menu. A card shows its group as a small label at the top.
- **Show / hide all:** `Ctrl+Alt+S` hides every note on the desktop, and pressing it again brings
  them back. If no notes are on the desktop, it puts all the notes of the
  group shown on the desktop there (every note, if that's **All notes**). With hundreds
  of notes that's hundreds of windows, so working one group at a time is lighter.
- **Trash and deleting:** **Move to trash** (right-click a card, or the note menu) is always safe: the note waits in **Trash**, where the ↺ icon restores it. Anything that can't be
  undone (**Delete forever**, **Empty trash**, deleting a group, tag or template, signing out)
  first opens a box that says exactly what will happen; nothing is deleted until you press its
  red button. Esc or **Cancel** backs out.
- Buttons on note cards are icons; hold the mouse over one to see what it does.
- **Find notes:** the box above the cards searches titles and text as you type (Arabic too:
  أحمد finds احمد, حليب finds والحليب). Next to it: filter by tag, color or "with reminder", and
  the sort order (last edited, created, title, color). Pinned notes always come first.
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
  too, so a restore can be undone. Each device keeps the last 30 versions per note.
- **Reminders:** note menu → Reminder. When it's due the note pops up with a banner (Snooze 10
  min / Done) and Windows shows a notification. Repeating reminders move to the next date when
  you press Done.
- **Templates:** note menu → **Save as template**. Then **New from template…** next to
  **+ New note** in the manager starts a note with that text, color and font. Delete templates
  in Settings → Templates. Templates sync to your other devices.
- **Settings** (manager or tray): language (English/العربية), theme (same as Windows, light or
  dark), defaults for new notes, start with Windows, fade unfocused notes, Google Drive sync and the
  global hotkeys.
- **Sync:** Settings → Google Drive sync → **Sign in with Google**. Your browser opens; sign in
  and come back. Notes then sync about every 30 seconds and shortly after each edit (tray →
  **Sync now** to do it at once). The manager's sidebar shows when it last synced. Where notes
  sit on this screen stays on this computer. If a note was edited on two devices at the same
  time, it shows a banner: look at the other version and pick one.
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
- **☰** opens the menu: all notes, notes without a group, your groups, **+ New group**, Trash
  and Settings (sign in with Google there to sync).
- In a note, **☰** at the top has color, text color, font, group, tags, reminder, pin, archive,
  checklist, duplicate, save as template, export as Markdown or text, trash and version history.
  Once you have templates, **New from template…** sits at the top of the note list.
- **Share to Waraqa:** in another app (browser, messages, …) choose **Share → Waraqa**: the
  shared text becomes a new note and opens for editing.
- The **search** button at the top finds a note, as `Ctrl+Alt+K` does on Windows.
- Settings → Theme switches dark mode (or follows the phone's setting).
- Search, filters and sort sit above the cards, like on Windows. **☰** → **Archive** shows archived
  notes; Settings has Tags and Backup (you choose where the file goes, e.g. Downloads or Drive).
- **Reminders** ring as a phone notification even when the app is closed; tap it to open the
  note, then **Snooze 10 min** or **Done**. The first reminder asks you to allow notifications.
  Done (or Snooze) on one device also clears the reminder on your other devices once they sync.
- The phone's back button closes the note, the menu or the page you're on.
- Get it from [Download and install](index.md#download-and-install), or build it yourself with [Build the Android app](install-android.md).

