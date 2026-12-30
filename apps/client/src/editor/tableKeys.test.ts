import { Editor, getExtensionField, sortExtensions, type KeyboardShortcutCommand } from "@tiptap/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { noteExtensions } from "./extensions";

afterEach(() => vi.unstubAllGlobals());

const ROWS = [
  ["1", "2"],
  ["3", "4"],
];

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

/** A note with the table above (or `content`), the cursor in its first text. */
function noteWith(content?: object[]) {
  const table = {
    type: "table",
    content: ROWS.map((cells) => ({
      type: "tableRow",
      content: cells.map((text) => ({ type: "tableCell", content: [paragraph(text)] })),
    })),
  };

  const editor = new Editor({
    element: null,
    extensions: noteExtensions(() => ""),
    content: { type: "doc", content: content ?? [table, paragraph("end")] },
  });

  let first = 0;

  editor.state.doc.descendants((node, pos) => {
    if (node.isText && !first) {
      first = pos;
    }
  });

  editor.commands.setTextSelection(first);

  return editor;
}

/** Runs `key` as the editor does: the extensions in priority order, until one handles it. */
function press(editor: Editor, key: string): boolean {
  return sortExtensions([...editor.extensionManager.extensions].reverse()).some((extension) => {
    const keys = getExtensionField<(() => Record<string, KeyboardShortcutCommand>) | undefined>(
      extension,
      "addKeyboardShortcuts",
      { name: extension.name, options: extension.options, storage: extension.storage, editor },
    );

    return keys?.()[key]?.({ editor }) ?? false;
  });
}

const rows = (editor: Editor) =>
  editor.state.doc.firstChild?.type.name === "table"
    ? editor.state.doc.firstChild.children.map((row) => row.children.map((cell) => cell.textContent))
    : null;

function after(key: string) {
  const editor = noteWith();

  expect(press(editor, key)).toBe(true);

  return rows(editor);
}

describe("table keys", () => {
  it("adds and deletes rows, columns and the table", () => {
    expect(after("Shift-Alt-ArrowUp")).toEqual([["", ""], ...ROWS]);

    expect(after("Shift-Alt-ArrowDown")).toEqual([ROWS[0], ["", ""], ROWS[1]]);

    expect(after("Mod-Shift-k")).toEqual([ROWS[1]]);

    expect(after("Shift-Alt-k")).toEqual([["2"], ["4"]]);

    expect(after("Mod-Shift-Delete")).toBeNull();
  });

  it.each([
    ["ltr", "Shift-Alt-ArrowLeft", ["", "1", "2"]],
    ["ltr", "Shift-Alt-ArrowRight", ["1", "", "2"]],
    ["rtl", "Shift-Alt-ArrowLeft", ["1", "", "2"]],
    ["rtl", "Shift-Alt-ArrowRight", ["", "1", "2"]],
  ])("adds a column on the arrow's side (%s, %s)", (direction, key, firstRow) => {
    const editor = noteWith();

    // Nothing is drawn in tests, so stand in for the drawn table and its direction.
    vi.stubGlobal("Element", class {});

    vi.stubGlobal("getComputedStyle", () => ({ direction }));

    const { view } = editor;

    vi.spyOn(editor, "view", "get").mockReturnValue(
      new Proxy(view, {
        get: (target, name) =>
          name === "domAtPos"
            ? () => ({ node: { parentElement: { closest: () => ({}) } }, offset: 0 })
            : Reflect.get(target, name),
      }),
    );

    expect(press(editor, key)).toBe(true);

    expect(rows(editor)?.[0]).toEqual(firstRow);
  });

  it("adds up the numbers", () => {
    expect(after("Mod-Shift-t")).toEqual([...ROWS, ["4", "6"]]);

    // Nothing above the first row: handled, unchanged.
    expect(after("Alt-=")).toEqual(ROWS);
  });

  it("leaves the keys alone outside a table", () => {
    const editor = noteWith([paragraph("text")]);

    for (const key of ["Shift-Alt-ArrowLeft", "Mod-Shift-t", "Alt-=", "Shift-Alt-k", "Mod-Shift-Delete"]) {
      expect(press(editor, key)).toBe(false);
    }
  });
});
