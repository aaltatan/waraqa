---
title: Notes Manager
nav_order: 5
---

# The Notes Manager
{: .no_toc }

Every note as a card: groups, tags, search, archive and trash.
{: .fs-6 .fw-300 }

1. TOC
{:toc}

---

![The Notes Manager: groups in the sidebar, search and filters above colored note cards](../assets/screenshots/manager.jpg)

Open it from the tray icon or with `Ctrl+Alt+M`. Closing it only hides it; Waraqa keeps running in
the tray.

## Cards

Each card shows the note's title, the start of its text, its group, its tags and when it was last
edited. A checklist shows how many items are done (**2/6**), and pinned notes have a pin and come
first.

- **Click** a card to open the note on the desktop.
- The button after the sort order switches to a **list**: one compact row per note. Click it again
  for cards.
- **Right-click** a card for quick actions, without opening the note:

![The card menu: Show on desktop, Pin to top of the list, Duplicate, Archive, Move to trash](../assets/screenshots/card-menu.jpg)

## Select several cards

- `Ctrl`+click cards to select them, or `Shift`+click to select everything between two cards.
- `Ctrl+A` selects all the cards shown.
- The bar above the cards (its **⋮**), or a right-click on a selected card, then acts on all of
  them: **Pin**, **Move to group**, **Merge into one note**, **Archive** or **Move to trash**.
- **Merge into one note** keeps the first card's note and adds each other note's title and text
  below it; the others go to the trash. **Undo** splits them again.
- `Esc` or **✕** ends the selection. `Ctrl+Z` (or **Undo**) brings back the whole batch.

## Groups

Groups are like folders for notes, for example *Home* and *Work*.

- **Make a group:** click **+** next to **Groups** in the sidebar.
- **Rename or delete** a group: right-click it.
- **Move a note** to a group: drag its card onto the group (or onto **No group**), or pick the
  group in the note's options (`Alt+O`).

**One group on the desktop at a time.** Clicking a group in the sidebar also makes it the group on
the desktop (it gets an eye icon): its notes show, other groups' notes leave the desktop. To show
every group again, use tray menu → **Show group ▸ All notes**. **All notes** in the sidebar only
lists every note; it doesn't change the desktop.

## Search and filters

Start typing in **Search notes** (`Ctrl+F`) to search titles and text as you type. Next to it:

- **All tags**: only notes with a tag.
- **All colors**: only notes of one color.
- **With reminder**: only notes that have a reminder.
- **Last edited**: the order (last edited, created, title, color or your own).

### Your own order

Choose **My order (drag)** as the order, then drag a card onto another one: it takes that card's
place. You can also right-click a card and choose **Move up** or **Move down**. New notes start at
the top, pinned notes stay first, and the order syncs to your other devices. Clear any search or
filter first; cards can't be moved while one is on.

Search understands Arabic spelling: أحمد finds احمد, and حليب finds الحليب and والحليب.

## Find a note from anywhere

Press `Ctrl+Alt+K` anywhere in Windows (or `Ctrl+K` in the Notes Manager). Type, use the arrow keys,
and press `Enter` to open the note.

![The Find a note box searching for "list" and showing the Shopping list note](../assets/screenshots/find.jpg)

Write `!word` to leave out notes with that word. The list on the right picks how words match:

| Choice | Finds |
|---|---|
| Keywords | every word, in any order, even inside a word |
| As typed | the whole text as one phrase |
| Whole words | each word only as a whole word (`ali` finds "Ali", not "Alia") |
| Close spelling | words spelt a little differently (`mohamad` finds "Mohammad") |
| Starts with | a title or line that starts with the text |
| Exact line | a title or line that is exactly the text |
| Closest first | similar letters, the closest notes at the top |

## Tags and pins

- **Tags** go across groups, for example *urgent* or *ideas*. Add them in the note's options
  (`Alt+O`): type a name and press `Enter`. Rename or delete tags in Settings → **Tags**.
- **Pin to top of the list** (`Alt+Shift+P`) keeps a note first in the Notes Manager.

## Archive and trash

- **Archive** (`Alt+Shift+A`) takes a note off the desktop and out of the list without deleting
  it. Find it under **Archive** in the sidebar, where **Unarchive** brings it back.
- **Move to trash** (`Alt+Shift+Delete`) moves a note to **Trash**. The ↺ icon there restores it.
- **Delete forever** and **Empty trash** can't be undone, so Waraqa asks first and says exactly
  what will go. Nothing is deleted until you press the red button.

{: .tip }
Right after you trash or archive a card, an **Undo** button shows for a few seconds.
