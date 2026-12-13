export type DiffLine = { kind: "same" | "added" | "removed"; text: string };

/** Line-by-line difference from `before` to `after` (longest common subsequence). */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = before === "" ? [] : before.split("\n");

  const b = after === "" ? [] : after.split("\n");

  // common[i][j]: how many lines a[i…] and b[j…] share, in order.
  // shortcut: lines × lines of memory, fine for notes; skip the equal start and end first if a huge note is slow.
  const common = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));

  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      common[i][j] = a[i] === b[j] ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);
    }
  }

  const lines: DiffLine[] = [];

  let i = 0;

  let j = 0;

  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      lines.push({ kind: "same", text: a[i] });

      i++;

      j++;
    } else if (j === b.length || (i < a.length && common[i + 1][j] >= common[i][j + 1])) {
      lines.push({ kind: "removed", text: a[i] });

      i++;
    } else {
      lines.push({ kind: "added", text: b[j] });

      j++;
    }
  }

  return lines;
}
