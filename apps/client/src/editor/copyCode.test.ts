import { getSchema } from "@tiptap/react";
import { describe, expect, it } from "vitest";
import { codeAt, popupPlace } from "./copyCode";
import { noteExtensions } from "./extensions";

const schema = getSchema(noteExtensions(() => ""));

const plain = (text: string) => ({ type: "text", text });

const code = (text: string) => ({ type: "text", text, marks: [{ type: "code" }] });

const doc = (...blocks: object[]) => schema.nodeFromJSON({ type: "doc", content: blocks });

const paragraph = (...content: object[]) => ({ type: "paragraph", content });

describe("codeAt", () => {
  // Positions: 1 "a " 3 "one" 6 " " 7 "كلمة سر" 14 " z"
  const note = doc(paragraph(plain("a "), code("one"), plain(" "), code("كلمة سر"), plain(" z")));

  it("finds the whole wrapped text from any position in it or at its edges", () => {
    for (const pos of [3, 4, 6]) {
      expect(codeAt(note, pos)?.text).toBe("one");
    }

    for (const pos of [7, 10, 14]) {
      expect(codeAt(note, pos)?.text).toBe("كلمة سر");
    }
  });

  it("finds nothing in ordinary text, an empty line or a code block", () => {
    expect(codeAt(note, 1)).toBeNull();

    expect(codeAt(note, 15)).toBeNull();

    expect(codeAt(doc({ type: "paragraph" }), 1)).toBeNull();

    expect(codeAt(doc({ type: "codeBlock", content: [plain("let a")] }), 3)).toBeNull();
  });

  it("keeps spaces and symbols exactly", () => {
    expect(codeAt(doc(paragraph(code(" p@ss  <w>& "))), 4)?.text).toBe(" p@ss  <w>& ");
  });
});

describe("popupPlace", () => {
  const area = { left: 0, top: 30, right: 200, bottom: 230 };

  const size = { width: 60, height: 24 };

  it("sits centered above the word", () => {
    expect(popupPlace({ left: 80, top: 100, right: 120, bottom: 120 }, size, area)).toEqual({ left: 70, top: 72 });
  });

  it("goes below when there is no room above", () => {
    expect(popupPlace({ left: 80, top: 35, right: 120, bottom: 55 }, size, area).top).toBe(59);
  });

  it("stays inside the note at both sides and in a very short note", () => {
    expect(popupPlace({ left: 0, top: 100, right: 20, bottom: 120 }, size, area).left).toBe(4);

    expect(popupPlace({ left: 185, top: 100, right: 200, bottom: 120 }, size, area).left).toBe(136);

    expect(popupPlace({ left: 80, top: 35, right: 120, bottom: 55 }, size, { ...area, bottom: 70 }).top).toBe(46);
  });
});
