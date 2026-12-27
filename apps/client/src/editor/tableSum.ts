import { TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { CellSelection, isInTable, selectedRect } from "@tiptap/pm/tables";
import type { Node } from "@tiptap/pm/model";
import type { Editor } from "@tiptap/react";
import { normalizeArabic } from "../db/normalize";

const cellText = (cell: Node) => cell.textBetween(0, cell.content.size, "\n").trim();

/** A cell's text as a plain number string ("$1,250.5" and "١٬٢٥٠٫٥" → "1250.5"), or null if it isn't just a number. */
function plainNumber(text: string): string | null {
  const s = normalizeArabic(text)
    .replace(/[\p{Sc}\u061c\u200e\u200f]/gu, "")
    .replace(/٬/g, ",")
    .replace(/٫/g, ".")
    .replace(/−/g, "-")
    .trim();

  return /^[+-]?(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/.test(s) ? s.replace(/,/g, "") : null;
}

/** Adds up the texts that are numbers, written the way they are (decimals, thousands separators, digits); null if none is. */
export function sumTexts(texts: string[]): string | null {
  const numeric = texts.filter((text) => plainNumber(text) !== null);

  if (numeric.length === 0) {
    return null;
  }

  const numbers = numeric.map((text) => plainNumber(text) ?? "");

  const decimals = Math.min(20, Math.max(...numbers.map((n) => (n.split(".")[1] ?? "").length)));

  return new Intl.NumberFormat(numeric.some((text) => /[٠-٩]/.test(text)) ? "ar-u-nu-arab" : "en", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: numeric.some((text) => /[,٬]/.test(text)),
  }).format(numbers.reduce((sum, n) => sum + Number(n), 0));
}

/**
 * The transaction that writes the sum of the numbers above into the cursor's cell, like Word's
 * =SUM(ABOVE). Null when nothing above is a number, or the cell holds text that would be lost.
 */
export function sumAbove(state: EditorState): Transaction | null {
  if (!isInTable(state) || state.selection instanceof CellSelection) {
    return null;
  }

  const { map, table, tableStart, left, top } = selectedRect(state);

  const at = map.map[top * map.width + left];

  const cell = table.nodeAt(at);

  if (!cell || (cellText(cell) !== "" && plainNumber(cellText(cell)) === null)) {
    return null;
  }

  // A Set, since a merged cell fills several rows of the map.
  const above = new Set(Array.from({ length: top }, (_, row) => map.map[row * map.width + left]));

  const sum = sumTexts(
    [...above].flatMap((pos) => {
      const node = table.nodeAt(pos);

      // A heading such as "2026" isn't part of the sum.
      return node && node.type.name !== "tableHeader" ? [cellText(node)] : [];
    }),
  );

  if (sum === null) {
    return null;
  }

  // Keeps the cell's alignment and formatting (a bold total) when summing again.
  const old = cell.firstChild;

  const paragraph = state.schema.nodes.paragraph.create(
    old?.type.name === "paragraph" ? old.attrs : null,
    state.schema.text(sum, old?.firstChild?.marks),
  );

  const start = tableStart + at + 1;

  const tr = state.tr.replaceWith(start, start + cell.content.size, paragraph);

  return tr.setSelection(TextSelection.create(tr.doc, start + 1 + sum.length)).scrollIntoView();
}

export function insertSum(editor: Editor) {
  const tr = sumAbove(editor.state);

  if (tr) {
    editor.view.dispatch(tr);

    editor.commands.focus();
  }
}
