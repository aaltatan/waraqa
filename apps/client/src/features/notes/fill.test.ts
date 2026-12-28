import { TableKit } from "@tiptap/extension-table";
import { EditorState, NodeSelection, TextSelection } from "@tiptap/pm/state";
import { getSchema, type JSONContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { NoteImage } from "../../editor/image";
import { fillFields, findFields, textToFill } from "./fill";

const names = (text: string) => findFields(text, "27 Dec 2026").map((f) => f.name);

const fill = (text: string, values: Record<string, string>) => fillFields(text, new Map(Object.entries(values)));

describe("findFields", () => {
  it("lists each name once, in order of appearance", () => {
    expect(names("{{client}} {{amount}} {{ client }}")).toEqual(["client", "amount"]);
  });

  it("takes names in any language, with spaces, digits, _ and -", () => {
    expect(names("{{اسم العميل}} {{مُحمّد}} {{order no}} {{a_b-1}}")).toEqual([
      "اسم العميل",
      "مُحمّد",
      "order no",
      "a_b-1",
    ]);
  });

  it("tells upper and lower case apart", () => {
    expect(names("{{Name}} {{name}}")).toEqual(["Name", "name"]);
  });

  it("leaves other braces alone", () => {
    expect(names('style={{ color: "red" }} {{}} {{a.b}} {one} {{a\nb}}')).toEqual([]);
  });

  it("prefills the first default that isn't empty", () => {
    expect(findFields("{{city}} {{city = Damascus }} {{city=Homs}}", "")).toEqual([
      { name: "city", initial: "Damascus" },
    ]);
  });

  it("prefills today's date, unless {{today}} has its own default", () => {
    expect(findFields("{{today}}", "27 Dec 2026")).toEqual([{ name: "today", initial: "27 Dec 2026" }]);

    expect(findFields("{{today=Monday}}", "27 Dec 2026")).toEqual([{ name: "today", initial: "Monday" }]);
  });
});

describe("fillFields", () => {
  it("fills every place a name is used", () => {
    expect(fill("Hi {{client}}, bye {{ client }}", { client: "Sami" })).toBe("Hi Sami, bye Sami");
  });

  it("keeps a placeholder as written while it has no value", () => {
    expect(fill("{{a}} {{b=1}}", { a: "", b: "" })).toBe("{{a}} {{b=1}}");

    expect(fill("{{constructor}}", {})).toBe("{{constructor}}");
  });

  it("puts values in exactly as typed", () => {
    expect(fill("{{a}}{{b}}", { a: "$& $1 {{b}}", b: "x" })).toBe("$& $1 {{b}}x");
  });

  it("changes nothing around the placeholders", () => {
    expect(fill("${{{name}}}", { name: "id" })).toBe("${id}");

    expect(fill("a\n\n\t{{x}}  b", { x: "1" })).toBe("a\n\n\t1  b");
  });
});

const schema = getSchema([StarterKit, TableKit, NoteImage]);

const text = (value: string, bold = false): JSONContent => ({
  type: "text",
  text: value,
  ...(bold && { marks: [{ type: "bold" }] }),
});

const p = (...content: (string | JSONContent)[]): JSONContent => ({
  type: "paragraph",
  content: content.map((c) => (typeof c === "string" ? text(c) : c)),
});

const row = (...cells: JSONContent[][]): JSONContent => ({
  type: "tableRow",
  content: cells.map((content) => ({ type: "tableCell", content })),
});

/** The note with the cursor at its start. */
const note = (...content: JSONContent[]) => EditorState.create({ doc: schema.nodeFromJSON({ type: "doc", content }) });

describe("textToFill", () => {
  it("takes the whole note when nothing is selected, one line per paragraph", () => {
    expect(textToFill(note(p("one"), p(), p("two")))).toBe("one\n\ntwo");
  });

  it("takes only the selected text", () => {
    const state = note(p("one"), p("two"));

    expect(textToFill(state.apply(state.tr.setSelection(TextSelection.create(state.doc, 6, 9))))).toBe("two");
  });

  it("takes the whole note when only a picture is selected", () => {
    const state = note(p("one"), { type: "image", attrs: { src: "data:image/png;base64,AA==", alt: "x" } });

    let at = -1;

    state.doc.descendants((node, pos) => {
      if (node.type.name === "image") {
        at = pos;
      }
    });

    expect(textToFill(state.apply(state.tr.setSelection(NodeSelection.create(state.doc, at))))).toBe("one");
  });

  it("keeps line breaks, and joins a placeholder that is partly bold", () => {
    expect(textToFill(note(p("a", { type: "hardBreak" }, "b")))).toBe("a\nb");

    expect(textToFill(note(p("{{cli", text("ent}}", true))))).toBe("{{client}}");
  });

  it("keeps code as it is, without the editor's empty line after it", () => {
    expect(textToFill(note({ type: "codeBlock", content: [text("x\n  y")] }, p()))).toBe("x\n  y");
  });

  it("puts a table row on one line, with tabs between its cells", () => {
    expect(textToFill(note({ type: "table", content: [row([p("a")], [p("b")]), row([p("1")], [p("2")])] }))).toBe(
      "a\tb\n1\t2",
    );

    expect(textToFill(note({ type: "table", content: [row([p("a"), p("b")], [p("c")])] }))).toBe("a b\tc");
  });

  it("keeps the line breaks of text selected inside one cell", () => {
    const code = "x // {{c}}\n  y()";
    const state = note({ type: "table", content: [row([{ type: "codeBlock", content: [text(code)] }], [p("b")])] });

    // The code starts after the table, row, cell and code block open.
    const inCell = TextSelection.create(state.doc, 4, 4 + code.length);

    expect(textToFill(state.apply(state.tr.setSelection(inCell)))).toBe(code);
  });

  it("leaves list markers out", () => {
    const item = (value: string) => ({ type: "listItem", content: [p(value)] });

    expect(textToFill(note({ type: "bulletList", content: [item("a"), item("b")] }))).toBe("a\nb");
  });
});
