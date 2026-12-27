import { AllSelection, EditorState, TextSelection } from "@tiptap/pm/state";
import { getSchema } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { extraRanges, multiCursorPlugin, setExtraRanges } from "./multiCursor";
import { wrapSelection } from "./wrapSelection";

const schema = getSchema([StarterKit]);

const PAIRS = ["''", '""', "``", "()", "[]", "{}", "<>"];

/** One block per line, with `from`–`to` selected. */
function stateWith(lines: string[], from: number, to: number, block = "paragraph") {
  const doc = schema.nodeFromJSON({
    type: "doc",
    content: lines.map((text) => ({ type: block, content: [{ type: "text", text }] })),
  });

  return EditorState.create({ doc, selection: TextSelection.create(doc, from, to), plugins: [multiCursorPlugin()] });
}

function type(state: EditorState, text: string, pairs = PAIRS) {
  const tr = wrapSelection(state, text, pairs);

  return tr && state.apply(tr);
}

const lines = (state: EditorState | null) => state?.doc.children.map((n) => n.textContent);

const selected = (state: EditorState | null) => state?.doc.textBetween(state.selection.from, state.selection.to);

describe("wrapSelection", () => {
  it("wraps the word and keeps it selected, so pairs nest", () => {
    const once = type(stateWith(["say hello now"], 5, 10), "(");

    expect(lines(once)).toEqual(["say (hello) now"]);

    expect(selected(once)).toBe("hello");

    expect(lines(once && type(once, '"'))).toEqual(['say ("hello") now']);
  });

  it("leaves the space a double-click also selects outside", () => {
    expect(lines(type(stateWith(["say hello now"], 5, 11), "<"))).toEqual(["say <hello> now"]);
  });

  it("types as usual with no selection, another character, or no pairs", () => {
    expect(type(stateWith(["hello"], 3, 3), "(")).toBeNull();

    expect(type(stateWith(["hello"], 1, 6), "x")).toBeNull();

    expect(type(stateWith(["hello"], 1, 6), ")")).toBeNull();

    expect(type(stateWith(["hello"], 1, 6), "(", [])).toBeNull();
  });

  it("uses the user's own pairs", () => {
    expect(lines(type(stateWith(["مرحبا"], 1, 6), "«", ["«»"]))).toEqual(["«مرحبا»"]);
  });

  it("wraps several paragraphs, and the whole note after Ctrl+A", () => {
    expect(lines(type(stateWith(["one", "two"], 1, 9), "["))).toEqual(["[one", "two]"]);

    const state = stateWith(["one", "two"], 1, 1);

    const all = state.apply(state.tr.setSelection(new AllSelection(state.doc)));

    expect(lines(type(all, "["))).toEqual(["[one", "two]"]);
  });

  it("wraps every multi-cursor selection", () => {
    const state = stateWith(["a b a"], 5, 6);

    const next = type(state.apply(setExtraRanges(state.tr, [{ from: 1, to: 2 }])), "{");

    expect(lines(next)).toEqual(["{a} b {a}"]);

    expect(selected(next)).toBe("a");

    expect(next && extraRanges(next)).toEqual([{ from: 2, to: 3 }]);
  });

  it("makes inline code of backticks, except in a code block", () => {
    const code = type(stateWith(["say hello"], 5, 10), "`");

    expect(lines(code)).toEqual(["say hello"]);

    expect(code?.doc.nodeAt(5)?.marks.map((m) => m.type.name)).toEqual(["code"]);

    expect(lines(type(stateWith(["say hello"], 5, 10, "codeBlock"), "`"))).toEqual(["say `hello`"]);
  });

  it("gives the pair the look of the text it wraps", () => {
    const state = stateWith(["say hello"], 5, 10);

    const bold = schema.mark("bold");

    const next = type(state.apply(state.tr.addMark(5, 10, bold)), "(");

    expect(next?.doc.firstChild?.lastChild?.text).toBe("(hello)");
  });
});
