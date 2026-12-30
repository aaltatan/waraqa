# Share Pictures Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On Android, sharing one picture to Waraqa opens the size and quality window, and Insert makes a new note with the picture.

**Architecture:** `MainActivity` turns the share into a deep link carrying the picture's `content://` address. The page takes it like any other link, reads the bytes through a Rust command, and shows the existing picture window. The note is created only on Insert.

**Tech Stack:** Tauri 2, Kotlin, Rust (`tauri-plugin-fs`), React, TypeScript, Zod, Vitest.

**Spec:** `docs/decisions/0027-share-pictures.md`

## Global Constraints

- No new dependency, migration or change to synced data.
- One picture per share: no `SEND_MULTIPLE` filter.
- Only `content://` addresses are read, at most 50 MB, in an async command.
- No note exists until Insert is pressed.
- Inserting, pasting and dropping a picture in an open note must work as before.
- TypeScript strict, no `any`; data from Rust is checked. No new texts: the window's own are reused.
- Blank lines after statements and around blocks, as in the existing code.
- Work in this worktree on `feat/share-pictures`. JS commands run in `apps/client`, Rust ones in `apps/client/src-tauri`.
- Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

1. The address can't be read any more (permission ended, file deleted): the window shows "This picture can't be opened", and no note is made (Task 2).
2. The back button with no note open closes the window instead of leaving the app (Task 2, by hand).
3. Text and picture arrive together: both are in the note, text below (Tasks 1 and 2).
4. A web page opens `com.waraqa.app://share?image=file:///…`: nothing is read (Task 1).
5. A share arrives while a note has unsaved typing: the typing is saved (Task 2, by hand).

## Files

| File | Change |
|---|---|
| `apps/client/src-tauri/gen/android/app/src/main/AndroidManifest.xml` | Accept `image/*` in the share filter |
| `apps/client/src-tauri/gen/android/app/src/main/java/com/waraqa/app/MainActivity.kt` | Picture share → link |
| `apps/client/src-tauri/src/share.rs`, `lib.rs` | `Incoming::Image`, `read_shared_image` |
| `apps/client/src/features/notes/notes.ts` + new `notes.test.ts` | `fromImage` |
| `apps/client/src/features/notes/ImageDialog.tsx` | Form no longer tied to an editor |
| `apps/client/src/app/mobile/MobileApp.tsx` | Take the picture, show the window, make the note |
| `docs/user-guide.md`, `docs/guide/android.md`, `CLAUDE.md`, the spec | Docs |

---

### Task 1: Receive a shared picture (Kotlin and Rust)

**Interfaces — Produces:**
- Link: `com.waraqa.app://share?image=<content address>&text=<optional text>`
- `Incoming::Image { uri: String, text: String }`, sent as `{"kind":"image","uri":"…","text":"…"}`; `text` is `""` when there is none.
- Command `read_shared_image(uri: String)`, Android only, returning `Result<tauri::ipc::Response, String>` (an `ArrayBuffer` in the page).

- [ ] **Step 1:** Set up the worktree: `pnpm install` in `apps/client`, and copy the git-ignored `apps/client/src-tauri/.env` from the main checkout without printing it. Run `pnpm test` and `cargo test`. Expected: both pass before any change.

- [ ] **Step 2:** Add a failing test in `share.rs`:

```rust
#[test]
fn reads_shared_pictures_by_content_address_only() {
    assert_eq!(
        read("com.waraqa.app://share?image=content%3A%2F%2Fmedia%2F1&text=milk"),
        Some(Incoming::Image { uri: "content://media/1".into(), text: "milk".into() })
    );

    assert_eq!(
        read("com.waraqa.app://share?image=content%3A%2F%2Fmedia%2F1"),
        Some(Incoming::Image { uri: "content://media/1".into(), text: String::new() })
    );

    assert_eq!(read("com.waraqa.app://share?image=file%3A%2F%2F%2Fdata%2Fnotes.db"), None);

    assert_eq!(read("com.waraqa.app://share?image=%2Fdata%2Fnotes.db"), None);
}
```

- [ ] **Step 3:** Run `cargo test share`. Expected: it fails to compile, since `Incoming::Image` doesn't exist.

- [ ] **Step 4:** Implement the variant and its branch in `incoming`. A link with an `image` parameter is never treated as a text share. Update the comment at the top of the file.

- [ ] **Step 5:** Add `read_shared_image` and register it in `lib.rs` beside `share_text`. Refuse any address that doesn't start with `content://`. Open it with `app.fs().open(FilePath::Url(..), ..)`, read-only. Read through `Read::take(50 MB + 1)` and return an error when more than 50 MB came. Run the blocking work in `tauri::async_runtime::spawn_blocking`.

- [ ] **Step 6:** Run `cargo test share` and `cargo clippy`. Expected: PASS, no warnings.

- [ ] **Step 7:** Add `<data android:mimeType="image/*" />` to the existing `SEND` filter. In `asDeepLink`, when the type starts with `image/`, take `EXTRA_STREAM` as a `Uri` and build the link. Its text is built the same way as for a text share, and left out when there is none. A share without a stream returns the intent unchanged. Update the function's comment.

- [ ] **Step 8:** Commit: `feat(android): accept a picture shared from another app`.

### Task 2: Show the window and make the note

**Interfaces — Consumes:** the `image` request and `read_shared_image` from Task 1.

**Produces:**
- `fromImage(src: string, text: string): { content: string; content_text: string }` in `notes.ts`
- `ImageForm({ file, used, onInsert, onClose }: { file: File; used: number; onInsert: (src: string) => void; onClose: () => void })`, exported from `ImageDialog.tsx`; `used` is what the note's pictures already take, in data URL characters.

- [ ] **Step 1:** Write failing tests in `notes.test.ts`. Mock `../../db` if importing `notes.ts` needs it. For `text` = `"milk\nخبز"` and `""`, check that:
  - the body's first block is `{ type: "image", attrs: { src, alt: "" } }`
  - the blocks after it equal `textToDoc(text).content`, so an empty text gives one empty paragraph
  - `schema.nodeFromJSON(JSON.parse(content)).check()` doesn't throw
  - `content_text` equals `getText(node, { blockSeparator: "\n", textSerializers })` with the editor's schema, as `image.test.ts` does

- [ ] **Step 2:** Run `pnpm vitest run src/features/notes/notes.test.ts`. Expected: FAIL, `fromImage` isn't exported.

- [ ] **Step 3:** Implement `fromImage` next to `fromText`, cleaning the text the same way. Run the test again. Expected: PASS.

- [ ] **Step 4:** Take the editor out of `ImageForm`. `ImageDialog({ editor })` keeps its signature and passes `imageBytes(editor.state.doc)`, the current insert code with `alt: file.name`, and a close that clears `useImageFile`.

- [ ] **Step 5:** In `MobileApp.tsx`:
  - add `{ kind: "image", uri, text }` to the `Incoming` schema
  - on such a request, call `setEditing(null)` (closing a note saves it), read the bytes, and keep `{ file: File, text }` in a `shared` state. If reading fails, keep an empty `File`, so the window shows its own "can't be opened" message
  - while `shared` is set, render `ImageForm` with `used={0}` and a key that changes with each share
  - on Insert, call `createNote` with the default look, `group_id: null` and `fromImage(src, shared.text)`, then `setEditing(id)`
  - add `Number(shared !== null)` to `depth`. `useBackButton` already closes an open dialog first

- [ ] **Step 6:** Run `pnpm test`, `pnpm typecheck` and `pnpm lint`. Expected: all pass.

- [ ] **Step 7:** Commit: `feat(android): make a note from a shared picture`.

### Task 3: Try it on a phone

Needs the owner's phone. **If HEIC photos fail and the phone's camera makes them, stop and ask the owner** before going on.

- [ ] **Step 1:** Build an APK as in `docs/install-android.md`. Installing it on the phone needs the owner's OK. Back up the notes first, and don't uninstall the installed app, since that deletes its notes.

- [ ] **Step 2:** Share a JPG, then a HEIC photo.

- [ ] **Step 3:** Go through the rest of the spec's by-hand list: gallery, browser and WhatsApp; app closed, open, and open on a note with unsaved typing; Cancel and back; a caption; a text share; and on Windows insert, paste and drop.

- [ ] **Step 4:** Write what was tested, and on which phone, in the spec.

### Task 4: Docs

- [ ] **Step 1:** Update **Share to Waraqa** in `docs/user-guide.md` and `docs/guide/android.md`: pictures too, one at a time, and what Insert and Cancel do. Change "text only" in the share line of `CLAUDE.md` §4.2 to "text or one picture".

- [ ] **Step 2:** Set the spec's status to **accepted** and delete this plan, as was done for Fill in and copy.

- [ ] **Step 3:** Commit: `docs: explain sharing pictures to Waraqa`.
