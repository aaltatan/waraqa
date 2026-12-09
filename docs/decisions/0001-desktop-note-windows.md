# 0001 — Desktop note windows (spike 0a)

Status: accepted · 2026-11-29 · spike branch `spike/phase-0`

## Question
Can Tauri 2 on Windows give us frameless, transparent, always-on-top note windows with drag,
roll-up and per-device geometry restore?

## Result: yes, with these rules
Tested on Windows 11, Tauri 2.13, WebView2, 125 % scaling.

1. **Create windows from an `async` command.** Building a webview window from a sync command can
   deadlock on Windows (wry#583).
2. **Serialize `open_note`.** Two concurrent calls for the same note (React StrictMode runs effects
   twice; "show all" during startup restore) both miss the "already open?" check and open
   duplicate windows. A mutex around check+build fixes it.
3. **Don't use `data-tauri-drag-region` and don't call `startDragging()` on mousedown.** Handing
   the press to Windows as a caption drag swallows the second click of a double-click, so roll-up
   was unreliable. Start the OS drag only after the mouse moves >3 px with the button held, and
   handle `dblclick` normally. (`maximizable(false)` as well, so a caption double-click can never
   maximize.)
4. **Roll-up must drop the 160×120 minimum size** (`setMinSize(null)`) and set `resizable(false)`.
   On expand, set `resizable(true)` **before** `setSize`; `setSize` on a non-resizable window was
   ignored.
5. **Restore geometry in Rust, including the rolled-up height.** If the page rolls itself up on
   mount, Rust's `set_size` from the restore can land after it and undo it. Rust builds the window
   hidden, sets size → position → rolled height, then shows it; the page only adopts the state.
6. **Store physical pixels** (`outerPosition()` / `innerSize()`) and restore with
   `PhysicalPosition` / `PhysicalSize`. Never save the height while rolled, so the row always holds
   the expanded height.
7. **Clamp off-screen positions** by probing a point inside the title bar against
   `available_monitors()`; if no monitor contains it, move to primary + (60, 60). Pure function
   `clamp()` with unit tests.
8. Transparent window + `shadow(false)` + rounded corners in CSS looks right; opacity is CSS
   background alpha (works). Later: the drop shadow is CSS too, drawn in an 8 px transparent margin
   (`SHADOW` in `windows.rs` and `NoteWindow.tsx`). `note_windows` still stores the note's own
   rectangle, so layouts saved before the margin don't move; Rust adds the margin when it opens a
   window, the page takes it off when it saves, and `snap.rs` lines up the notes, not the windows.
9. Note windows got their own capability (`note-*`): `core:default` plus start-dragging,
   set-size, set-min-size, set-resizable, set-always-on-top, close, and `sql`. Custom commands
   such as `open_note` are callable from every window until we add an app permission manifest;
   do that in phase 1.

## Not covered
- Mixed-DPI multi-monitor setups (physical coordinates across monitors with different scales).
- Snap/edge behavior, z-order restore, tray, single-instance. Launching the exe twice opens a
  second instance whose WebView2 can fail with `0x800700AA` (data folder in use), which is one more
  reason `single-instance` is needed in phase 1.

## Dev-environment gotcha
When the app is launched from inside the Claude desktop app's shell, Windows (MSIX) virtualizes
`%APPDATA%`. Editing the DB from a second process in that context forked the DB file into a
private copy while the WAL stayed at the real path; after that, reads worked but writes failed
silently. This doesn't affect real installs, but don't poke the dev DB from another process
while the app runs. Also: `tauri-plugin-sql` swallows errors unless you catch them, so the
repository layer must catch and surface every write error.
