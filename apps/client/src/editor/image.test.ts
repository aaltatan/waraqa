import { getSchema, getText, getTextSerializersFromSchema } from "@tiptap/react";
import { describe, expect, it } from "vitest";
import { noteExtensions } from "./extensions";
import { fitSize, imageBytes } from "./image";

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
