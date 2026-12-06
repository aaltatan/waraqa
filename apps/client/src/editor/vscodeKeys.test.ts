import { EditorState, TextSelection, type Transaction } from "@tiptap/pm/state";
import { getSchema } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { addCursor, deleteAll, editAll, extraRanges, multiCursorPlugin } from "./multiCursor";
import { copyLine, deleteLine, moveLine, selectNextOccurrence } from "./vscodeKeys";

const schema = getSchema([StarterKit]);

const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

/** A note with these lines, the cursor in line `line` (0-based) after its first character. */
function stateWith(lines: string[], line: number) {
  const doc = schema.nodeFromJSON({ type: "doc", content: lines.map(p) });

  let pos = 0;

  for (let i = 0; i < line; i++) {
    pos += doc.child(i).nodeSize;
  }

  return EditorState.create({ doc, selection: TextSelection.create(doc, pos + 2), plugins: [multiCursorPlugin()] });
}

function apply(state: EditorState, command: (s: EditorState, d: (tr: Transaction) => void) => boolean) {
  let next = state;

  command(state, (tr) => {
    next = state.apply(tr);
  });

  return next;
}

const lines = (state: EditorState) => state.doc.children.map((n) => n.textContent);

const cursorLine = (state: EditorState) => state.selection.$from.parent.textContent;

describe("line commands", () => {
  it("moves a line down and up, keeping the cursor on it", () => {
    const down = apply(stateWith(["a", "b", "c"], 0), moveLine(1));

    expect(lines(down)).toEqual(["b", "a", "c"]);

    expect(cursorLine(down)).toBe("a");

    const up = apply(stateWith(["a", "b", "c"], 2), moveLine(-1));

    expect(lines(up)).toEqual(["a", "c", "b"]);

    expect(cursorLine(up)).toBe("c");
  });

  it("leaves the first line in place when moved up", () => {
    expect(lines(apply(stateWith(["a", "b"], 0), moveLine(-1)))).toEqual(["a", "b"]);
  });

  it("copies a line, the cursor going to the copy below", () => {
    const down = apply(stateWith(["a", "b"], 0), copyLine(1));

    expect(lines(down)).toEqual(["a", "a", "b"]);

    expect(down.selection.$from.index(0)).toBe(1);

    const up = apply(stateWith(["a", "b"], 0), copyLine(-1));

    expect(up.selection.$from.index(0)).toBe(0);
  });

  it("deletes a line, and empties the only one", () => {
    expect(lines(apply(stateWith(["a", "b"], 0), deleteLine))).toEqual(["b"]);

    expect(lines(apply(stateWith(["a"], 0), deleteLine))).toEqual([""]);
  });

  it("selects the word, then its next occurrence", () => {
    const word = apply(stateWith(["one two", "two"], 0), selectNextOccurrence);

    expect(word.doc.textBetween(word.selection.from, word.selection.to)).toBe("one");

    const s = stateWith(["two one two"], 0);

    const first = apply(s, selectNextOccurrence);

    const second = apply(first, selectNextOccurrence);

    expect(second.selection.from).toBe(9);

    expect(extraRanges(second)).toEqual([{ from: 1, to: 4 }]);

    // Every occurrence is selected: nothing more to add.
    expect(apply(second, selectNextOccurrence).selection.from).toBe(9);
  });

  it("edits every selected occurrence at once", () => {
    let s = apply(stateWith(["cat dog cat", "cat"], 0), selectNextOccurrence);

    s = apply(apply(s, selectNextOccurrence), selectNextOccurrence);

    s = s.apply(editAll(s, "X"));

    expect(lines(s)).toEqual(["X dog X", "X"]);

    // Cursors after each edit; Backspace then deletes at every one.
    s = s.apply(deleteAll(s, -1));

    expect(lines(s)).toEqual([" dog ", ""]);
  });

  it("adds cursors with a click and types at all of them", () => {
    let s = stateWith(["ab", "cd"], 0);

    s = s.apply(addCursor(s, 6));

    s = s.apply(editAll(s, "!"));

    expect(lines(s)).toEqual(["a!b", "c!d"]);

    // A plain cursor move drops the extra cursors.
    s = s.apply(s.tr.setSelection(TextSelection.create(s.doc, 1)));

    expect(extraRanges(s)).toEqual([]);
  });
});
