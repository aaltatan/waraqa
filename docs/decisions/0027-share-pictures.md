# 0027 — Share a picture to Waraqa (Android)

Status: **accepted** · 2026-12-31

## Context

Waraqa is in Android's share menu for text only. To keep a receipt or a screenshot, you have to make a
note first and pick the picture from inside it.

Goal: share one picture from any Android app and get a new note with that picture in it.

Not goals: several pictures at once, adding to an existing note, sharing pictures *out* of Waraqa, other
files such as PDFs, Windows.

It would be a failure if a share left empty notes behind, or if a picture was lost without a message.

## Decision

Chosen by the owner:

- Waraqa **asks for size and quality first**, in the window that pictures already use.
- **One picture per share.**

The rest is proposed.

### What you see

1. In another app: **Share → Waraqa**. Waraqa opens with the **Insert image** window: a preview, the
   size, the quality and the resulting KB. It starts on Medium, as today.
2. **Insert** makes the note and opens it.
3. **Cancel**, the back button or a tap outside the window makes no note.

- The note is made on **Insert**, not before, so there is never an empty one to clean up.
- The picture comes first. Text that came with it goes below, otherwise an empty line for typing.
- The note goes in no group and gets the default look, as with shared text.
- A note that is open at that moment is saved and closed first, as with shared text.
- A second share while the window is open replaces the first one.
- With several pictures selected, Waraqa isn't in the share menu.
- A picture that can't be read shows the window's own message ("This picture can't be opened…"), and
  **Insert** stays off.

### How it's built

- **`AndroidManifest.xml`**: the share filter also accepts `image/*`.
- **`MainActivity.kt`**: `asDeepLink` turns a shared picture into
  `com.waraqa.app://share?image=<its content:// address>&text=…`. Only the address travels in the link,
  not the picture.
- **`share.rs`**: `Incoming` gets `Image { uri, text }`. Only `content://` addresses count, because a
  web page can open these links too, and one must not name the app's own files.
- **`share.rs`**: a new command, `read_shared_image`, reads the picture through `tauri-plugin-fs`, which
  opens such addresses, and returns its bytes. It takes `content://` only, stops at 50 MB, and is async
  so reading doesn't freeze the app.
- **`ImageDialog.tsx`**: the form gets what it needs passed in (space already used, what Insert does)
  instead of the editor, so the phone app can show it with no note open. Inserting in an open note works
  as before.
- **`MobileApp.tsx`**: reads the picture as soon as the link arrives, since Android's permission to read
  it is temporary. Insert calls `createNote` with a body of the picture plus the text. If a
  newer share arrives while a picture is still being read, the older one is dropped. If saving the note
  fails, the window opens again with the picture.
- **Back button**: `useBackButton` now listens to Android's back button through Tauri
  (`onBackButtonPress`) while anything is open. It used to go through the browser history, but Android
  skips history entries added without a touch, so back left the app from anything a share had opened,
  shared text included.
- A small function, `fromImage`, next to `fromText` in `notes.ts`, builds that body.

There is no new dependency, database change or change to what syncs.

### Approaches considered

| Approach | Trade-off |
|---|---|
| **Ask size first** (picked) | One extra tap; readable receipts, and it reuses the picture window |
| Save right away at a fixed size | Fastest; small print can be lost for good |
| Ask once for several pictures | Good for many pages; needs a rule for pictures that don't fit in 1.5 MB |

For passing the picture on, copying it to a temporary file first would outlast Android's permission, but
those files would need cleaning up. The address is enough, because the picture is read at once.

## Consequences

- The picture's file name isn't kept, so previews show `🖼` alone.
- Android ends the permission if it closes the app before the picture is read: share it again.
- HEIC photos opened on the test phone (Android 17). An older phone's built-in browser may not read them;
  then they get the message above, and converting them would be a separate change.
- As with any picture, versions up to 0.1.19 show the note blank (ADR 0022).

## Checks

- Rust tests: a link with a picture, with and without text; other kinds of address are refused.
- TypeScript tests: the note body with and without text, and that its plain text matches what the editor
  would save.
- By hand on a phone, first of all: share a JPG and a HEIC photo, before the rest is polished.
- By hand on a phone: from the gallery, a browser and WhatsApp; with Waraqa closed, open, and open on a
  note with unsaved typing; Cancel and the back button; a photo with a caption; sharing text still works.
- On Windows: insert, paste and drop a picture still work.
- Docs: `docs/user-guide.md`, `docs/guide/android.md`, and the Android share line in `CLAUDE.md` §4.2.

Tested on an Android emulator (API 37, debug build): a share from Google Photos; a JPG, a PNG and
an unreadable file; Waraqa closed, open, and open on a note with unsaved typing; a caption; a second
share; a failed save; the back button; shared text.

Tested by the owner on a Galaxy S25 (Android 17, signed build, updated from 0.1.21), all working: notes
and sync after the update; a photo from the gallery, WhatsApp and a browser; a HEIC photo; back from the
picture window; back after sharing text.

Tested on Windows in a separate debug copy with its own data: the picture button with a chosen file, a size
change, paste (Cancel and Insert), text copied together with a picture, dropping a file, and saving. The
clicks, paste and drop were made by a script. `main`'s window gave the same results.
