import { TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { CellSelection, isInTable, selectedRect } from "@tiptap/pm/tables";

/**
 * Excel's Ctrl+D (down) and Ctrl+R (right): copies the cell above, or the one before, into the cursor's
 * cell. With several cells selected, the first row (or column) of the selection is copied to the rest.
 * False outside a table; inside one the key is always handled, even with nothing to copy.
 */
export const fillCells =
  (dir: "down" | "right") =>
  (state: EditorState, dispatch?: (tr: Transaction) => void): boolean => {
    if (!isInTable(state)) {
      return false;
    }

    const { map, table, tableStart, left, right, top, bottom } = selectedRect(state);

    /** Target cell → the cell in row (or column) `line` to copy from. A merged cell isn't its own source. */
    const copiesFrom = (line: number) => {
      const copies = new Map<number, number>();

      for (let row = top; row < bottom; row++) {
        for (let col = left; col < right; col++) {
          const to = map.map[row * map.width + col];

          const from = map.map[dir === "down" ? line * map.width + col : row * map.width + line];

          if (from !== to && !copies.has(to)) {
            copies.set(to, from);
          }
        }
      }

      return copies;
    };

    const first = dir === "down" ? top : left;

    let copies = copiesFrom(first);

    if (copies.size === 0 && first > 0) {
      copies = copiesFrom(first - 1);
    }

    if (copies.size === 0 || !dispatch) {
      return true;
    }

    const tr = state.tr;

    // Last cell first, so each change leaves the positions of the ones still to do alone.
    for (const [to, from] of [...copies].sort((a, b) => b[0] - a[0])) {
      const target = table.nodeAt(to);

      const source = table.nodeAt(from);

      if (target && source) {
        const start = tableStart + to + 1;

        tr.replaceWith(start, start + target.content.size, source.content);

        if (!(state.selection instanceof CellSelection)) {
          tr.setSelection(TextSelection.near(tr.doc.resolve(start + source.content.size), -1));
        }
      }
    }

    dispatch(tr.scrollIntoView());

    return true;
  };
