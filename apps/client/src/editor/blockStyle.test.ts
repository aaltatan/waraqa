import { EditorState, TextSelection } from "@tiptap/pm/state";
import { getSchema } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { applyBlockStyle, blockStyleAt, BlockStyleAttrs } from "./blockStyle";

const schema = getSchema([StarterKit, BlockStyleAttrs]);

const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

const doc = schema.nodeFromJSON({
  type: "doc",
  content: [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "عنوان" }] }, p("one"), p("two")],
});

const blocks = (state: EditorState) => (state.doc.toJSON() as { content: { attrs: object }[] }).content.map((b) => b.attrs);

describe("applyBlockStyle", () => {
  it("styles every paragraph and heading in the selection, and only those", () => {
    const state = EditorState.create({ doc });

    // From inside the heading to inside "one": "two" stays as it was.
    const tr = state.tr.setSelection(TextSelection.create(state.doc, 2, 10));

    applyBlockStyle(tr, { textAlign: "center", lineHeight: "2" });

    const next = state.apply(tr);

    expect(blocks(next)).toEqual([
      { level: 2, textAlign: "center", lineHeight: "2" },
      { textAlign: "center", lineHeight: "2" },
      { textAlign: null, lineHeight: null },
    ]);

    expect(blockStyleAt(next)).toEqual({ textAlign: "center", lineHeight: "2" });
  });

  it("stores the defaults as null and leaves the other attribute alone", () => {
    const state = EditorState.create({ doc });

    const first = state.tr.setSelection(TextSelection.create(state.doc, 9));

    applyBlockStyle(first, { textAlign: "end", lineHeight: "1" });

    const styled = state.apply(first);

    const back = styled.tr;

    applyBlockStyle(back, { textAlign: "start" });

    const reset = styled.apply(back);

    expect(blocks(reset)[1]).toEqual({ textAlign: null, lineHeight: "1" });

    expect(blockStyleAt(reset)).toEqual({ textAlign: "start", lineHeight: "1" });
  });

  it("reads notes saved without the attributes", () => {
    const old = schema.nodeFromJSON({ type: "doc", content: [p("plain")] });

    expect(blockStyleAt(EditorState.create({ doc: old }))).toEqual({ textAlign: "start", lineHeight: "1.5" });
  });
});
