# 0023 — Copy popup on backtick words

Status: **accepted** · 2026-12-15

## Context

Notes hold short things people paste elsewhere: passwords, commands, phone numbers. Selecting
exactly that text is fiddly, above all on a phone. Typing `` `word` `` already marks text as inline
code, but nothing copies it, and it looks almost like the text around it.

Not a goal: code blocks (three backticks), a new kind of mark, or a history of copied items.

## Decision

Chosen by the owner:

- **Every** backtick word gets the popup, including those in existing notes.
- We build the popup ourselves, as one editor extension (`editor/copyCode.ts`) next to
  `noteLink.ts`, shared by Windows and Android.

How it behaves:

- **Opens** when the mouse rests on the word (Windows), on a tap (Android), or when the cursor is
  in the word. Not while text is selected, and not while the word is being typed.
- **Holds** one button, **Copy**. It copies the whole wrapped text exactly, without the backticks,
  then shows "Copied" for about a second and closes. If copying fails it says so.
- **Closes** on Escape, typing, or moving away. Moving from the word onto the popup keeps it open.
  While the note scrolls it follows the word and closes once the word is out of sight: on a phone,
  tapping a word opens the keyboard, which scrolls the note.
- **Sits** just above the word, or below it when there is no room, and always inside the window.
- Works in locked notes. Pressing it doesn't move the cursor or take the focus.
- Backtick words get a faint background, so it's clear which ones can be copied.

Copying uses the web view's own clipboard call on both platforms, because the clipboard plugin is
only loaded on Windows. If that call is refused, the older `execCommand("copy")` is tried.

### Approaches considered

| Approach | Trade-off |
|---|---|
| **Our own popup** (picked) | No new dependency, works in locked notes; we write the positioning |
| TipTap's bubble menu | Positioning is ready; needs `@floating-ui/dom`, and hover is still ours to write |
| A new "copyable" mark | Popup only where wanted; changes the note format, so older app versions may not understand it |

## Consequences

- The note's content doesn't change, so sync, merge, encryption, backup and Markdown export don't
  either.
- The popup can't reach outside its note window, so in a very small note it may cover nearby text.
- Copied text stays on the clipboard like any other copy. Waraqa doesn't clear it, so a copied
  password can show up in Windows' clipboard history.

## Checks

- Automated tests: finding the whole wrapped text from any position in it (including two wrapped
  words in one line, Arabic text, and code blocks being skipped), and the popup's placement.
- By hand: hover, cursor and locked note on Windows; tap on a real Android phone.
- Strings in Arabic and English; `docs/user-guide.md` and `docs/guide/writing.md` updated.
