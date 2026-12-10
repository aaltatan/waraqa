import { describe, expect, it, vi } from "vitest";
import { mergeBodies } from "./merge";

vi.mock("../../db", () => ({ select: vi.fn(), execute: vi.fn(), update: vi.fn() }));

const note = (title: string, text: string) => ({
  title,
  content: JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] }),
  content_text: text,
});

describe("mergeBodies", () => {
  it("keeps the first body, then each other note's title in bold and its body after a line", () => {
    const merged = mergeBodies([note("Shopping", "milk"), note("", "bread"), note("Calls", "office")]);

    const doc = JSON.parse(merged.content) as { content: { type: string; content?: { text: string }[] }[] };

    expect(doc.content.map((b) => b.type)).toEqual([
      "paragraph",
      "horizontalRule",
      "paragraph",
      "horizontalRule",
      "paragraph",
      "paragraph",
    ]);

    expect(doc.content[4].content?.[0].text).toBe("Calls");

    expect(merged.content_text).toBe("milk\n\nbread\n\nCalls\noffice");
  });
});
