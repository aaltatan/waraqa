import { Editor, getSchema, getText, getTextSerializersFromSchema } from "@tiptap/react";
import { describe, expect, it } from "vitest";
import { noteExtensions } from "./extensions";
import { fitSize, imageBytes, insertImage } from "./image";

const schema = getSchema(noteExtensions(() => ""));

const src = "data:image/webp;base64,AAAA";

const image = (attrs: object) => ({ type: "image", attrs });

const doc = (...content: object[]) => schema.nodeFromJSON({ type: "doc", content });

describe("fitSize", () => {
  it("limits the longest side and keeps the proportions", () => {
    expect(fitSize(4000, 3000, 1024)).toEqual({ width: 1024, height: 768 });

    expect(fitSize(3000, 4000, 640)).toEqual({ width: 480, height: 640 });
  });

  it("never enlarges, keeps the original size for 0, and never gives an empty side", () => {
    expect(fitSize(300, 200, 1024)).toEqual({ width: 300, height: 200 });

    expect(fitSize(4000, 3000, 0)).toEqual({ width: 4000, height: 3000 });

    expect(fitSize(5000, 2, 640)).toEqual({ width: 640, height: 1 });
  });
});

describe("images in a note", () => {
  it("keeps the picture, its name and width in the saved body", () => {
    const saved = doc(image({ src, alt: "قطة.jpg", width: 200 })).toJSON() as { content: object[] };

    expect(saved.content[0]).toMatchObject(image({ src, alt: "قطة.jpg", width: 200 }));
  });

  it("counts every picture's size, nested ones too", () => {
    expect(imageBytes(doc(image({ src }), { type: "blockquote", content: [image({ src })] }))).toBe(2 * src.length);

    expect(imageBytes(doc({ type: "paragraph" }))).toBe(0);
  });

  it("gives an image-only note some text, so it doesn't count as empty", () => {
    const text = getText(doc(image({ src, alt: "cat.jpg" })), {
      blockSeparator: "\n",
      textSerializers: getTextSerializersFromSchema(schema),
    });

    expect(text.trim()).toBe("🖼 cat.jpg");
  });

  it("takes only stored pictures from pasted HTML, never ones on the web", () => {
    const tags = schema.nodes.image.spec.parseDOM?.map((rule) => rule.tag);

    expect(tags).toEqual(['img[src^="data:image/"]']);
  });
});

describe("insertImage", () => {
  const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

  /** Inserts a picture with the cursor at `at`, then types; gives the note's blocks as text. */
  function insertThenType(content: object[], at: number) {
    const editor = new Editor({
      element: null,
      extensions: noteExtensions(() => ""),
      content: { type: "doc", content },
    });

    editor.commands.setTextSelection(at);

    insertImage(editor, src, "new");

    editor.view.dispatch(editor.state.tr.replaceSelectionWith(editor.schema.text("typed")));

    return editor.state.doc.children.map((node) => (node.type.name === "image" ? "[picture]" : node.textContent));
  }

  it("leaves the cursor after the picture, so what is typed or pasted next doesn't replace it", () => {
    // At the end, in the middle of a line, and in an empty note.
    expect(insertThenType([paragraph("one")], 4)).toEqual(["one", "[picture]", "typed"]);

    expect(insertThenType([paragraph("onetwo")], 4)).toEqual(["one", "[picture]", "typedtwo"]);

    expect(insertThenType([{ type: "paragraph" }], 1)).toEqual(["[picture]", "typed"]);
  });

  it("makes a line to write on between two pictures", () => {
    const picture = image({ src, alt: "old" });

    expect(insertThenType([paragraph("one"), picture, paragraph("end")], 4)).toEqual([
      "one",
      "[picture]",
      "typed",
      "[picture]",
      "end",
    ]);
  });
});
