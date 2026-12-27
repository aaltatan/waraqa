import { Editor, getSchema } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it, vi } from "vitest";
import { ignoredWords, replaceWord, wordAt } from "./spelling";

const schema = getSchema([StarterKit]);

const doc = schema.nodeFromJSON({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "I don't recieve " },
        { type: "text", text: "mail" },
      ],
    },
    {
      type: "paragraph",
      content: [{ type: "text", text: "مدرسةة" }, { type: "hardBreak" }, { type: "text", text: "Recieve" }],
    },
  ],
});

describe("wordAt", () => {
  it("finds the word around a position, edges included", () => {
    // "I don't recieve mail" starts at 1.
    expect(wordAt(doc, 5)?.text).toBe("don't");

    for (const pos of [9, 12, 16]) {
      expect(wordAt(doc, pos)).toEqual({ from: 9, to: 16, text: "recieve" });
    }
  });

  it("finds Arabic words and words after a line break at the right positions", () => {
    const [, second] = ignoredWords(doc, ["recieve"]);

    expect(second && doc.textBetween(second.from, second.to)).toBe("Recieve");

    expect(wordAt(doc, 24)?.text).toBe("مدرسةة");
  });

  it("finds nothing outside text", () => {
    expect(wordAt(doc, 0)).toBeNull();
  });
});

describe("ignoredWords", () => {
  it("matches whole words, ignoring case", () => {
    expect(ignoredWords(doc, ["recieve"])).toHaveLength(2);

    expect(ignoredWords(doc, ["reciev"])).toEqual([]);
  });
});

describe("replaceWord", () => {
  const word = { from: 9, to: 16, text: "recieve" };

  // Only the state is needed; the tests have no DOM.
  const fake = (text: string) => {
    const dispatch = vi.fn();

    const state = {
      doc: schema.nodeFromJSON({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] }),
      tr: { insertText: vi.fn(() => "tr") },
    };

    return { editor: { state, view: { dispatch, focus: vi.fn() } } as unknown as Editor, dispatch, tr: state.tr };
  };

  it("replaces the word", () => {
    const { editor, dispatch, tr } = fake("I don't recieve mail");

    replaceWord(editor, word, "receive");

    expect(tr.insertText).toHaveBeenCalledWith("receive", 9, 16);

    expect(dispatch).toHaveBeenCalledOnce();
  });

  it("leaves the note alone if the text there changed since the menu opened", () => {
    for (const text of ["short", "Something else entirely"]) {
      const { editor, dispatch } = fake(text);

      replaceWord(editor, word, "receive");

      expect(dispatch).not.toHaveBeenCalled();
    }
  });
});
