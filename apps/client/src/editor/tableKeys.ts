import { isInTable } from "@tiptap/pm/tables";
import { Extension, type Editor } from "@tiptap/react";
import { addTotalRow, insertSum, sumAbove } from "./tableSum";

/** Whether the cursor's table runs right to left. Asks the table, since a cell's direction follows its own text. */
export function isRtlTable(editor: Editor): boolean {
  const { node } = editor.view.domAtPos(editor.state.selection.from);

  const table = (node instanceof Element ? node : node.parentElement)?.closest("table");

  return !!table && getComputedStyle(table).direction === "rtl";
}

/** A key for each command of the note's Table menu; its two fill keys are in vscodeKeys.ts. */
export const TableKeys = Extension.create({
  name: "tableKeys",
  addKeyboardShortcuts() {
    const { editor } = this;

    /** Adds a column on the side the arrow points to, whichever way the table runs. */
    const addColumn = (side: "left" | "right") => () => {
      if (!isInTable(editor.state)) {
        return false;
      }

      return (side === "left") === isRtlTable(editor)
        ? editor.commands.addColumnAfter()
        : editor.commands.addColumnBefore();
    };

    /** In a table the key is always handled, even with nothing to add up. */
    const sum = (command: typeof sumAbove) => () => {
      insertSum(editor, command);

      return isInTable(editor.state);
    };

    // Shift+Alt+↑/↓ and Ctrl+Shift+K reach these in a table because the line commands skip tables,
    // except in a list inside a cell, where they act on the list item.
    return {
      "Shift-Alt-ArrowUp": () => editor.commands.addRowBefore(),
      "Shift-Alt-ArrowDown": () => editor.commands.addRowAfter(),
      "Shift-Alt-ArrowLeft": addColumn("left"),
      "Shift-Alt-ArrowRight": addColumn("right"),
      "Mod-Shift-t": sum(addTotalRow),
      "Alt-=": sum(sumAbove),
      "Mod-Shift-k": () => editor.commands.deleteRow(),
      "Shift-Alt-k": () => editor.commands.deleteColumn(),
      "Mod-Shift-Delete": () => editor.commands.deleteTable(),
    };
  },
});
