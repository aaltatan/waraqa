import { Extension } from "@tiptap/react";

/** Column count of a grid-table border line like "+------+-------+", or 0 if the line isn't one. */
export function gridColumns(line: string): number {
  const trimmed = line.trim();

  return /^\+(?:[-=]+\+)+$/.test(trimmed) ? trimmed.split("+").length - 2 : 0;
}

/** Typing a line like "+------+-------+" and pressing Enter turns it into a table with that many columns. */
export const GridTable = Extension.create({
  name: "gridTable",

  // Runs before StarterKit's own Enter handling.
  priority: 1000,

  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => {
        const { $from, empty } = editor.state.selection;

        const cols = $from.parent.type.name === "paragraph" ? gridColumns($from.parent.textContent) : 0;

        if (!empty || cols === 0) {
          return false;
        }

        return editor
          .chain()
          .deleteRange({ from: $from.start(), to: $from.end() })
          .insertTable({ rows: 2, cols, withHeaderRow: true })
          .run();
      },
    };
  },
});
