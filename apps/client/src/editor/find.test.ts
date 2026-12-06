import { getSchema } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { findMatches } from "./find";

const schema = getSchema([StarterKit]);

const doc = schema.nodeFromJSON({
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Milk and milk" }] },
    {
      type: "paragraph",
      content: [{ type: "text", text: "a" }, { type: "hardBreak" }, { type: "text", text: "MILK" }],
    },
  ],
});

describe("findMatches", () => {
  it("finds every occurrence, ignoring case, at the right positions", () => {
    const matches = findMatches(doc, "milk");

    expect(matches).toHaveLength(3);

    for (const m of matches) {
      expect(doc.textBetween(m.from, m.to).toLowerCase()).toBe("milk");
    }
  });

  it("finds nothing for an empty query", () => {
    expect(findMatches(doc, "")).toEqual([]);
  });
});
