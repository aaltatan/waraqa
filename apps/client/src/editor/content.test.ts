import { describe, expect, it } from "vitest";
import { parseContent, textToDoc } from "./content";

describe("parseContent", () => {
  it("drops empty text nodes, which the editor refuses to load", () => {
    const doc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "a" },
            { type: "text", text: "" },
          ],
        },
      ],
    };

    expect(parseContent(JSON.stringify(doc))).toEqual({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "a" }] }],
    });
  });

  it("returns undefined for a body that isn't JSON", () => {
    expect(parseContent("not json")).toBeUndefined();
  });
});

describe("textToDoc", () => {
  it("makes one paragraph per line, Windows line ends too, with no empty text nodes", () => {
    expect(textToDoc("milk\r\n\r\nbread")).toEqual({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "milk" }] },
        { type: "paragraph" },
        { type: "paragraph", content: [{ type: "text", text: "bread" }] },
      ],
    });
  });
});
