import { TableKit } from "@tiptap/extension-table";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { getSchema } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { addTotalRow, sumAbove, sumTexts } from "./tableSum";

const schema = getSchema([StarterKit, TableKit]);

/** A table with a header row, and the cursor in the last row's cell of `col`. */
function stateOf(rows: string[][], col: number) {
  const doc = schema.nodeFromJSON({
    type: "doc",
    content: [
      {
        type: "table",
        content: rows.map((cells, i) => ({
          type: "tableRow",
          content: cells.map((text) => ({
            type: i === 0 ? "tableHeader" : "tableCell",
            content: [{ type: "paragraph", content: text ? [{ type: "text", text }] : [] }],
          })),
        })),
      },
    ],
  });

  const cells: number[] = [];

  doc.descendants((node, pos) => {
    if (node.type.name === "tableCell" || node.type.name === "tableHeader") {
      cells.push(pos);
    }
  });

  const cell = cells[cells.length - rows[0].length + col];

  return EditorState.create({ doc, selection: TextSelection.create(doc, cell + 2) });
}

const lastRow = (state: EditorState) => {
  const out: string[] = [];

  state.doc.firstChild?.lastChild?.forEach((cell) => void out.push(cell.textContent));

  return out;
};

describe("sumTexts", () => {
  it("adds numbers without floating point noise, keeping their style", () => {
    expect(sumTexts(["0.1", "0.2"])).toBe("0.3");

    expect(sumTexts(["1,250.50", "$750"])).toBe("2,000.50");

    expect(sumTexts(["١٬٢٠٠", "٣٠٠"])).toBe("١٬٥٠٠");

    expect(sumTexts(["5", "-7"])).toBe("-2");
  });

  it("skips what isn't a number", () => {
    expect(sumTexts(["10", "", "tea", "2026-12-27", "1\n2", "5"])).toBe("15");

    expect(sumTexts(["", "tea"])).toBeNull();
  });
});

describe("addTotalRow", () => {
  it("adds a row with the sum of each column that has numbers", () => {
    const rows = [
      ["Item", "2026", "Paid"],
      ["Tea", "10", "1.5"],
      ["Milk", "5", ""],
    ];

    const state = stateOf(rows, 1);

    const tr = addTotalRow(state);

    expect(tr?.doc.firstChild?.childCount).toBe(4);

    expect(tr && lastRow(state.apply(tr))).toEqual(["", "15", "1.5"]);

    // The cursor waits in the empty first cell.
    expect(tr?.selection.$from.parent.textContent).toBe("");
  });

  it("does nothing with no numbers, or outside a table", () => {
    expect(addTotalRow(stateOf([["Item"], ["Tea"]], 0))).toBeNull();

    expect(addTotalRow(EditorState.create({ schema }))).toBeNull();
  });
});

describe("sumAbove", () => {
  const rows = [
    ["Item", "2026"],
    ["Tea", "10"],
    ["Milk", "5"],
  ];

  it("writes the sum of its own column, without the heading", () => {
    const state = stateOf([...rows, ["Total", ""]], 1);

    const tr = sumAbove(state);

    expect(tr && lastRow(state.apply(tr))).toEqual(["Total", "15"]);

    expect(tr?.selection.$from.parent.textContent).toBe("15");
  });

  it("updates an old sum", () => {
    const state = stateOf([...rows, ["Total", "99"]], 1);

    const tr = sumAbove(state);

    expect(tr && lastRow(state.apply(tr))).toEqual(["Total", "15"]);
  });

  it("does nothing over text, with no numbers above, or outside a table", () => {
    expect(sumAbove(stateOf([...rows, ["Total", "n/a"]], 1))).toBeNull();

    expect(sumAbove(stateOf([...rows, ["", ""]], 0))).toBeNull();

    expect(sumAbove(EditorState.create({ schema }))).toBeNull();
  });
});
