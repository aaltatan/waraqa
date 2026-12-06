import { describe, expect, it } from "vitest";
import { parseContent } from "./content";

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
