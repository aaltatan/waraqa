import { getSchema, getText, getTextSerializersFromSchema } from "@tiptap/react";
import { describe, expect, it, vi } from "vitest";
import { textToDoc } from "../../editor/content";
import { noteExtensions } from "../../editor/extensions";
import { fromImage } from "./notes";

vi.mock("../../db", () => ({}));

const schema = getSchema(noteExtensions(() => ""));

const src = "data:image/webp;base64,AAAA";

describe("fromImage", () => {
  it.each(["milk\nخبز", ""])("puts the picture first and the text %j below it", (text) => {
    const { content, content_text } = fromImage(src, text);

    const body = JSON.parse(content) as { content: object[] };

    expect(body.content).toEqual([{ type: "image", attrs: { src, alt: "" } }, ...textToDoc(text).content]);

    const node = schema.nodeFromJSON(body);

    node.check();

    // The same plain text the editor saves, or opening the note would look like an edit.
    expect(content_text).toBe(
      getText(node, { blockSeparator: "\n", textSerializers: getTextSerializersFromSchema(schema) }),
    );
  });
});
