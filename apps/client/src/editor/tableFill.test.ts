import { TableKit } from "@tiptap/extension-table";
import { EditorState, TextSelection, type Transaction } from "@tiptap/pm/state";
import { CellSelection } from "@tiptap/pm/tables";
import { getSchema } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { fillCells } from "./tableFill";

const schema = getSchema([StarterKit, TableKit]);

const ROWS = [
  ["a", "b", "c"],
  ["d", "", "f"],
  ["g", "h", ""],
];

/** The table above with the cursor in cell `from`, or cells `from` to `to` selected (counted from 0). */
function stateOf(from: number, to?: number) {
  const doc = schema.nodeFromJSON({
    type: "doc",
    content: [
      {
        type: "table",
        content: ROWS.map((cells) => ({
          type: "tableRow",
          content: cells.map((text) => ({
            type: "tableCell",
            content: [{ type: "paragraph", content: text ? [{ type: "text", text, marks: [{ type: "bold" }] }] : [] }],
          })),
        })),
      },
    ],
  });

  const cells: number[] = [];

  doc.descendants((node, pos) => {
    if (node.type.name === "tableCell") {
      cells.push(pos);
    }
  });

  const selection =
    to === undefined ? TextSelection.create(doc, cells[from] + 2) : CellSelection.create(doc, cells[from], cells[to]);

  return EditorState.create({ doc, selection });
}

function fill(state: EditorState, dir: "down" | "right") {
  let next = state;

  const handled = fillCells(dir)(state, (tr: Transaction) => {
    next = state.apply(tr);
  });

  return { handled, next, rows: next.doc.firstChild?.children.map((r) => r.children.map((c) => c.textContent)) };
}

describe("fillCells", () => {
  it("copies the cell above, with its formatting, and leaves the cursor at its end", () => {
    const { rows, next } = fill(stateOf(4), "down");

    expect(rows).toEqual([ROWS[0], ["d", "b", "f"], ROWS[2]]);

    expect(next.selection.$from.nodeBefore?.marks[0]?.type.name).toBe("bold");
  });

  it("copies the cell before, replacing what's there", () => {
    expect(fill(stateOf(8), "right").rows).toEqual([ROWS[0], ROWS[1], ["g", "h", "h"]]);

    expect(fill(stateOf(2), "right").rows).toEqual([["a", "b", "b"], ROWS[1], ROWS[2]]);
  });

  it("fills a selection from its own first row or column", () => {
    const down = fill(stateOf(0, 7), "down");

    expect(down.rows).toEqual([ROWS[0], ["a", "b", "f"], ["a", "b", ""]]);

    expect(down.next.selection).toBeInstanceOf(CellSelection);

    expect(fill(stateOf(3, 8), "right").rows).toEqual([ROWS[0], ["d", "d", "d"], ["g", "g", "g"]]);
  });

  it("handles the key with nothing to copy, but not outside a table", () => {
    expect(fill(stateOf(1), "down")).toMatchObject({ handled: true, rows: ROWS });

    expect(fill(stateOf(3), "right")).toMatchObject({ handled: true, rows: ROWS });

    expect(fillCells("down")(EditorState.create({ schema }))).toBe(false);
  });
});
