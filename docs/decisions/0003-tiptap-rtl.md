# 0003 — TipTap with mixed Arabic/English and RTL checklists (spike 0d)

Status: accepted · 2026-11-29

## Question
Can TipTap render mixed Arabic/English paragraphs and checklists so each block takes its own
direction?

## Result
- TipTap 3.35 has a built-in `textDirection: "auto"` editor option. It adds `dir="auto"` to
  **every** node (it also ends up in the ProseMirror JSON as `attrs.dir`). We don't need a custom
  extension.
- Paragraphs work: Arabic paragraphs with embedded English are RTL and right-aligned; English ones
  with embedded Arabic are LTR.
- **List and checklist items do not.** `dir="auto"` skips descendants that have their own `dir`,
  and the text of an `<li>` sits in a `<p dir="auto">`, so every `<li>` resolved to LTR and
  Arabic checklist items showed the checkbox on the left.

## Decision
Fix it in CSS, with no editor change:

```css
.ProseMirror li:has(> p:first-child:dir(rtl), > div > p:first-child:dir(rtl)) { direction: rtl; }
.ProseMirror ul:not([data-type="taskList"]) > li, .ProseMirror ol > li { margin-inline-start: 1.25em; }
```

Task items are a flex row (`label` + content), so in an RTL item the checkbox lands on the start
(right) side. The list indent sits on the item, not the list, so mixed-direction lists work.
Verified: Arabic items have the checkbox and bullet on the right, English items on the left, in
the same list.

## Open
- Needs a WebView with `:has()` and `:dir()`: fine for evergreen WebView2. Check the Android
  WebView version in 0b.
- Font: the spike used the system font (Segoe UI). Bundling an Arabic font (CLAUDE.md §4.3) needs a
  font package or checked-in font files; decide in phase 1.
