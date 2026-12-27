# Fill in and copy: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In notes marked "Has placeholders", ask once for each `{{name}}` in the selection (or whole note) and copy the finished plain text.

**Architecture:** A synced on/off field on the note, built like `locked`. Pure functions in `fill.ts` turn the editor's selection into text and fill the placeholders. One `FillForm` component is shown in its own window on Windows and in a `<dialog>` on Android.

**Tech Stack:** Tauri 2 (Rust), React + TypeScript, TipTap/ProseMirror, SQLite, Zod, Vitest.

**Spec:** [docs/decisions/0024-fill-in-and-copy.md](../docs/decisions/0024-fill-in-and-copy.md)

## Global Constraints

- No new dependency. No change to an applied migration; the next one is version 12.
- TypeScript strict, no `any`. Every UI string goes through i18n in both `en.ts` and `ar.ts`.
- Tailwind logical utilities only (`ms-`, `pe-`, `text-start`, …).
- A blank line after each statement or small related group, before every `return`, and around blocks.
- Values typed in the form are never saved, synced or logged.
- Paths below are relative to `apps/client/` unless they start with `docs/` or `CLAUDE.md`.
- Commits end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.
- This file lives outside `docs/` because that folder is the public website. Delete it once the work is done.

## Before Task 1

The spelling-suggestions work is staged but not committed, and it touches files this plan changes
(`NoteWindow.tsx`, `lib.rs`, `en.ts`, `ar.ts`, `CLAUDE.md`, both guides). The owner commits it first, or says to.
Then create the branch `feat/fill-in-and-copy`.

## Review Focus

1. A placeholder that is partly bold (`{{cli` + bold `ent}}`) is still one placeholder → Task 2.
2. A note ending in a code block has an empty line after it in the editor; the copied text must not end with a line break → Task 2.
3. A table cell with two paragraphs must stay in its row when pasted into Excel → Task 2.
4. Only a picture or blank space is selected: use the whole note instead of an empty form → Task 2.
5. A placeholder named like a JavaScript built-in (`{{constructor}}`), left empty, stays as written → Task 2.

---

### Task 1: The mark, stored and synced

**Files:**
- Modify: `src-tauri/src/migrations.rs`, `src/features/notes/notes.ts`, `src/features/sync/store.ts`, `src/sync/files.ts`, `src/features/backup/backup.ts`
- Test: `src/features/sync/store.test.ts`, `src/features/backup/backup.test.ts`, `src/features/search/filter.test.ts` (fixture only)

**Interfaces:**
- Produces: `Note.fill_in: number` (0 or 1), changed with `changeNote(note, { fill_in: 1 })`; payload field `fillIn?: boolean`.

- [ ] **Step 1: Write the failing tests**

In `store.test.ts`, extend the "leaves `locked`, `paper` and `sortOrder` out" test: add `fill_in: 0` to `row`, `fill_in: 1` to the "shut" note, and:

```ts
expect(rows.get("open")?.fields).not.toHaveProperty("fillIn");

expect(rows.get("shut")?.fields.fillIn).toBe(true);
```

In `backup.test.ts`, import `Backup` as well and add:

```ts
it("reads notes from backups made before placeholders as unmarked", () => {
  const old = {
    id: "n", title: "", content: "{}", content_text: "", color: "yellow", text_color: null,
    font_family: "x", font_size: 14, group_id: null, pinned: 0, archived_at: null, trashed_at: null,
    created_at: 1, updated_at: 1,
  };

  expect(Backup.shape.notes.element.parse(old).fill_in).toBe(0);

  expect(Backup.shape.notes.element.parse({ ...old, fill_in: 1 }).fill_in).toBe(1);
});
```

- [ ] **Step 2:** Run `pnpm test`. Expected: both new checks FAIL.

- [ ] **Step 3: Add the field**
  - Migration 12, "notes with placeholders": `ALTER TABLE notes ADD COLUMN fill_in INTEGER NOT NULL DEFAULT 0;` with the comment `-- Synced: {{name}} in the note's text is a placeholder (ADR 0024).`
  - `NoteRow`: `fill_in: z.number()`; add `"fill_in"` to `EDITABLE`.
  - `createNote`: accept optional `fill_in` in `NewNote`, insert `init.fill_in ?? 0`. `duplicateNote` passes the whole note, so it then keeps the mark.
  - `store.ts`: `fillIn: "fill_in"` in `COLUMNS.note.map`, `"fillIn"` in `BOOLEAN_FIELDS`, `fillIn: false` in `OMIT_DEFAULT`.
  - `files.ts`: `fillIn: z.boolean().optional()` in the note payload.
  - `BackupNote`: `fill_in: z.number().default(0)`.
  - Add `fill_in: 0` to the note fixture in `filter.test.ts`, and to any other that `pnpm typecheck` names.

- [ ] **Step 4:** Run `pnpm test && pnpm typecheck`, then `cargo test` in `src-tauri`. Expected: all pass. The generic merge tests already cover per-field clocks.

- [ ] **Step 5:** Commit: `feat(notes): add a synced placeholders mark to notes`

---

### Task 2: Find and fill placeholders

**Files:**
- Create: `src/features/notes/fill.ts`
- Test: `src/features/notes/fill.test.ts`

**Interfaces:**
- Produces:

```ts
export type Field = { name: string; initial: string };

/** Each placeholder once, in order of appearance. `today` prefills {{today}} unless it has its own default. */
export function findFields(text: string, today: string): Field[];

/** `text` with each placeholder replaced; one with no value, or an empty one, stays as written. */
export function fillFields(text: string, values: ReadonlyMap<string, string>): string;

/** The selection as plain text, or the whole note when the selection holds no text. */
export function textToFill(state: EditorState): string;
```

- [ ] **Step 1: Write the failing tests**

```ts
const names = (text: string) => findFields(text, "27 Dec 2026").map((f) => f.name);

const fill = (text: string, values: Record<string, string>) => fillFields(text, new Map(Object.entries(values)));

// findFields
expect(names("{{client}} {{amount}} {{ client }}")).toEqual(["client", "amount"]);
expect(names("{{اسم العميل}} {{مُحمّد}} {{order no}} {{a_b-1}}")).toEqual(["اسم العميل", "مُحمّد", "order no", "a_b-1"]);
expect(names("{{Name}} {{name}}")).toEqual(["Name", "name"]);
expect(names('style={{ color: "red" }} {{}} {{a.b}} {one} {{a\nb}}')).toEqual([]);
expect(findFields("{{city}} {{city = Damascus }} {{city=Homs}}", "")).toEqual([{ name: "city", initial: "Damascus" }]);
expect(findFields("{{today}}", "27 Dec 2026")).toEqual([{ name: "today", initial: "27 Dec 2026" }]);
expect(findFields("{{today=Monday}}", "27 Dec 2026")).toEqual([{ name: "today", initial: "Monday" }]);

// fillFields
expect(fill("Hi {{client}}, bye {{ client }}", { client: "Sami" })).toBe("Hi Sami, bye Sami");
expect(fill("{{a}} {{b=1}}", { a: "", b: "" })).toBe("{{a}} {{b=1}}");
expect(fill("{{a}}{{b}}", { a: "$& $1 {{b}}", b: "x" })).toBe("$& $1 {{b}}x");
expect(fill("{{constructor}}", {})).toBe("{{constructor}}");
expect(fill("${{{name}}}", { name: "id" })).toBe("${id}");
expect(fill("a\n\n\t{{x}}  b", { x: "1" })).toBe("a\n\n\t1  b");
```

For `textToFill`, build states with `getSchema([StarterKit, TableKit, NoteImage])` as in `editor/tableSum.test.ts`, one test each:

| Note | Selection | Result |
|---|---|---|
| paragraphs `one`, empty, `two` | cursor | `"one\n\ntwo"` |
| paragraphs `one`, `two` | `two` | `"two"` |
| paragraph `a`, hard break, `b` | cursor | `"a\nb"` |
| `{{cli` + bold `ent}}` | cursor | `"{{client}}"` |
| code block `x\n  y`, then an empty paragraph | cursor | `"x\n  y"` |
| table `a b` / `1 2` | cursor | `"a\tb\n1\t2"` |
| table row whose first cell has paragraphs `a`, `b` and second `c` | cursor | `"a b\tc"` |
| paragraph `one` and an image | the image | `"one"` |
| bullet list `a`, `b` | cursor | `"a\nb"` |

- [ ] **Step 2:** Run `pnpm test fill`. Expected: FAIL, `./fill` not found.

- [ ] **Step 3: Implement `fill.ts`**

The pattern and the block walk are decisions, so they're given here:

```ts
/** {{name}} or {{name=default}}: letters of any language (with their marks), digits, spaces, _ and -. */
const PLACEHOLDER = /\{\{[ \t]*([\p{L}\p{N}_-](?:[\p{L}\p{M}\p{N}_ -]*[\p{L}\p{M}\p{N}_-])?)[ \t]*(?:=([^{}\n]*))?\}\}/gu;

function lines(node: Node): string[] {
  // One line per row, so Excel puts the cells in columns.
  if (node.type.name === "tableRow") {
    return [node.children.map((cell) => lines(cell).join(" ").replace(/\n/g, " ")).join("\t")];
  }

  if (node.isTextblock) {
    return [node.textBetween(0, node.content.size, "", (leaf) => (leaf.type.name === "hardBreak" ? "\n" : ""))];
  }

  return node.children.flatMap(lines);
}
```

`textToFill` walks `selection.content().content` (it also covers selected table cells), joins with `\n`, and drops line breaks at the very end. If the result is blank, it does the same for `state.doc`. Defaults are trimmed, and the first non-empty one counts. `fillFields` uses a replacer function, so `$` in a value is plain text.

- [ ] **Step 4:** Run `pnpm test fill && pnpm typecheck && pnpm lint`. Expected: pass.

- [ ] **Step 5:** Commit: `feat(notes): find and fill placeholders in a note's text`

---

### Task 3: The form, on Windows

**Files:**
- Create: `src/features/notes/FillForm.tsx`, `src/app/note/FillWindow.tsx`, `src-tauri/capabilities/fill.json`
- Modify: `src/editor/copyCode.ts` (export `copyText`), `src/main.tsx`, `src/features/desktop/desktop.ts`, `src/app/note/NoteWindow.tsx`, `src-tauri/src/windows.rs`, `src-tauri/src/lib.rs`, `src/i18n/en.ts`, `src/i18n/ar.ts`

**Interfaces:**
- Consumes: `Note.fill_in` (Task 1); `findFields`, `fillFields`, `textToFill` (Task 2).
- Produces: `FillForm({ text, onClose }: { text: string; onClose: () => void })`; `openFill(id: string, windowTitle: string, text: string): Promise<unknown>` in `desktop.ts`; the i18n keys below.

- [ ] **Step 1: Add the strings**

| Key | en | ar |
|---|---|---|
| `fill.mark` | Has placeholders | فيها حقول للتعبئة |
| `fill.open` | Fill in and copy… | تعبئة ونسخ… |
| `fill.title` | Fill in and copy | تعبئة ونسخ |
| `fill.preview` | Preview | معاينة |
| `fill.empty` | Still empty: {count} | حقول فارغة: {count} |
| `fill.none` | No placeholders here. Write one like {example}. | لا توجد حقول هنا. اكتب حقلاً مثل {example}. |

`translate` reads `{…}` as its own variable, so pass `{ example: "{{client}}" }` and never write double braces in a string. Reuse `edit.copy`, `edit.copyFailed`, `confirm.cancel`, `note.sendWhatsApp` and `note.share`.

- [ ] **Step 2: Build `FillForm`**
  - Fields come from `findFields(text, today)`, where `today` is `Intl.DateTimeFormat(lang, { dateStyle: "medium" })`. Values are a `Map` in state, starting from each `initial`.
  - One labelled `<input dir="auto">` per field, the first with `autoFocus`; names shown with `dir="auto"`.
  - Preview: a scrolling `<pre dir="auto">` that wraps, holding `fillFields(text, values)`.
  - `fill.empty` in a `role="status"` line while any value is empty; `fill.none` when there are no fields.
  - Submit (Copy, Enter): `copyText(final)`. True: `onClose()`. False: show `edit.copyFailed` with `role="alert"` and stay open.
  - Second button: on Windows `copyText(final)`, then `sendNote({ title: "", content_text: final }, "whatsapp")`; on Android `shareNote({ title: "", content_text: final })`, which has no length limit. Then `onClose()`. If it fails, show the error and stay open.
  - Cancel calls `onClose()`. Style it like `RenameDialog`, with the fields and preview scrolling and the buttons always visible.

- [ ] **Step 3: Add the window**
  - `windows.rs`: `pub async fn open_fill(app: AppHandle, id: String, window_title: String, text: String) -> Result<(), String>`, modelled on `open_rename`: label `fill-{id}`, 420×480, minimum 320×300, resizable. The text is passed with `.initialization_script(format!("window.__FILL_TEXT__ = {};", serde_json::to_string(&text)…))`. If the window is already open, send it a `fill:text` event with the new text and focus it. Register it in `lib.rs` next to `open_rename` with `#[cfg(desktop)]`.
  - `capabilities/fill.json`: copy `rename.json`, with identifier `fill`, windows `fill-*` and its own description. Same four permissions.
  - `FillWindow.tsx`: checks `window.__FILL_TEXT__` with `z.string()`, listens for `fill:text` on its own window only (`getCurrentWindow().listen`), and gives `FillForm` a new `key` for each new text so old values are dropped. Escape and `onClose` close the window.
  - `main.tsx`: route labels starting with `fill-`, lazy-loaded, loading settings as `isRename` does.

- [ ] **Step 4: Offer it in `NoteWindow`**
  - `const fillIn = () => editor && void openFill(id, t("fill.title"), textToFill(editor.state));`
  - Change `MenuEntry` to `Command | { label; icon; items }`, so a top-level item can show a tick.
  - ☰ menu, after Lock: `fill.mark` with `checked: note.fill_in === 1`, toggling through `changeNote`. When marked, `fill.open` follows it (icon `template`, shortcut `Alt+C`). The shortcut then works only in marked notes.
  - Title bar, next to the lock: an `iconButton` with icon `template`, labelled `fill.open`, only when marked.
  - Right-click menu: `fill.open` in both the locked and unlocked lists, only when marked.

- [ ] **Step 5:** Run `pnpm test && pnpm typecheck && pnpm lint`, then `cargo clippy && cargo test` in `src-tauri`. Expected: pass.

- [ ] **Step 6: Check by hand** with `pnpm tauri dev --config <file>`, where the file sets another `identifier` (such as `com.waraqa.devtest`), so the real notes are never opened
  - Unmarked note: no icon, no command, `Alt+C` does nothing.
  - Marked note: whole note, then a selection; icon, both menus and `Alt+C`; also locked and rolled up.
  - Paste a table's headers into Excel, a function into a code editor, and an Arabic message of over 400 letters through WhatsApp (cut there, full on the clipboard).
  - Open the form, then run the command again with another selection: the form shows the new text.
  - Enter copies and closes; Escape and Cancel leave the clipboard alone. Arabic UI reads right to left.

- [ ] **Step 7:** Commit: `feat(desktop): fill in placeholders and copy the result`

---

### Task 4: The form, on Android

**Files:**
- Modify: `src/features/notes/FillForm.tsx` (add `FillDialog`), `src/app/mobile/MobileApp.tsx`, `src/app/note/NoteMenu.tsx`

**Interfaces:**
- Consumes: `FillForm` and the `fill.*` keys (Task 3), `textToFill` (Task 2).
- Produces: `FillDialog({ text, onClose }: { text: string; onClose: () => void })`; `NoteMenu` prop `onFill?: () => void`.

- [ ] **Step 1:** Add `FillDialog`: a modal `<dialog>` like `RenameDialog` around `FillForm`, at most the height of the screen above the keyboard (`max-h-[calc(100dvh-1rem)]`).
- [ ] **Step 2:** `NoteMenu`, after Lock: a `fill.mark` button with `aria-pressed`, toggling `fill_in`; when marked and `onFill` is given, a `fill.open` button.
- [ ] **Step 3:** `MobileApp`'s open note: state `filling: string | null`, set to `textToFill(editor.state)` when opened. Header icon next to the lock when marked, `onFill` for the menu, and `<FillDialog>` while `filling` isn't null.
- [ ] **Step 4:** Run `pnpm test && pnpm typecheck && pnpm lint`. Expected: pass.
- [ ] **Step 5: Check by hand on a real phone:** mark a note, copy into WhatsApp, share, use a selection, the keyboard doesn't cover the buttons, the back button closes the form, and the mark arrives on Windows after a sync.
- [ ] **Step 6:** Commit: `feat(android): fill in placeholders and copy or share the result`

---

### Task 5: Documentation

**Files:**
- Modify: `docs/user-guide.md`, `docs/guide/writing.md`, `docs/guide/desktop-notes.md`, `docs/guide/android.md`, `docs/guide/sync.md`, `docs/decisions/0024-fill-in-and-copy.md`, `CLAUDE.md`

- [ ] **Step 1:** `writing.md`: a section "Fill in and copy" after "Copy a word in one click", with one message, one Excel and one code example, defaults, `{{today}}`, and how to mark a note. This site is built with Jekyll, which treats `{{…}}` as its own code: wrap every example in `{% raw %}` … `{% endraw %}`, here and in the user guide and ADR 0024.
- [ ] **Step 2:** `desktop-notes.md`: two rows in the menu table (**Has placeholders**; **Fill in and copy…** `Alt+C`). `user-guide.md`: the menu list and a short entry. `android.md`: the ⋮ list. `sync.md`: add the mark next to "the lock".
- [ ] **Step 3:** `CLAUDE.md` §5.1, note payload: `fillIn?` (its `{{name}}`s are placeholders; left out while false).
- [ ] **Step 4:** ADR 0024: status **accepted**, and "Everything below is proposed" becomes "The rest:".
- [ ] **Step 5:** Commit: `docs: explain fill in and copy`
