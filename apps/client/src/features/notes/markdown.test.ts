import { describe, expect, it } from "vitest";
import { toMarkdown } from "./markdown";

const text = (t: string, ...marks: string[]) => ({ type: "text", text: t, marks: marks.map((type) => ({ type })) });

const p = (...content: object[]) => ({ type: "paragraph", content });

const doc = (...content: object[]) => JSON.stringify({ type: "doc", content });

describe("toMarkdown", () => {
  it("keeps a picture, inside the file", () => {
    const src = "data:image/webp;base64,AAAA";

    expect(toMarkdown(doc({ type: "image", attrs: { src, alt: "my [cat].jpg" } }))).toBe(`![my cat.jpg](${src})\n`);
  });

  it("keeps a code block's language", () => {
    const code = (language: string | null) => ({ type: "codeBlock", attrs: { language }, content: [text("a = 1")] });

    expect(toMarkdown(doc(code("python"), code(null)))).toBe("```python\na = 1\n```\n\n```\na = 1\n```\n");
  });

  it("writes headings, marks, links and paragraphs", () => {
    const link = { type: "text", text: "site", marks: [{ type: "link", attrs: { href: "https://example.com" } }] };

    expect(
      toMarkdown(
        doc(
          { type: "heading", attrs: { level: 2 }, content: [text("Plan")] },
          p(text("bold", "bold"), text(" and "), text("gone", "strike"), text(" "), link),
          p(text("حليب"), { type: "hardBreak" }, text("خبز")),
        ),
      ),
    ).toBe("## Plan\n\n**bold** and ~~gone~~ [site](https://example.com)\n\nحليب  \nخبز\n");
  });

  it("writes checklists and nested lists", () => {
    const task = (checked: boolean, t: string) => ({ type: "taskItem", attrs: { checked }, content: [p(text(t))] });

    const li = (...content: object[]) => ({ type: "listItem", content });

    expect(
      toMarkdown(
        doc(
          { type: "taskList", content: [task(true, "milk"), task(false, "bread")] },
          {
            type: "orderedList",
            attrs: { start: 1 },
            content: [li(p(text("one")), { type: "bulletList", content: [li(p(text("inner")))] }), li(p(text("two")))],
          },
        ),
      ),
    ).toBe("- [x] milk\n- [ ] bread\n\n1. one\n   - inner\n2. two\n");
  });

  it("writes tables", () => {
    const row = (cell: string, ...cells: string[]) => ({
      type: "tableRow",
      content: cells.map((c) => ({ type: cell, content: [p(text(c))] })),
    });

    expect(
      toMarkdown(doc({ type: "table", content: [row("tableHeader", "a", "b"), row("tableCell", "1", "2")] })),
    ).toBe("| a | b |\n| --- | --- |\n| 1 | 2 |\n");
  });

  it("handles an empty note", () => {
    expect(toMarkdown(doc(p()))).toBe("\n");
  });
});
