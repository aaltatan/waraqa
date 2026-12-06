/** A ProseMirror (TipTap) JSON node, loosely: only what checklist commands look at. */
export type DocNode = { type?: unknown; attrs?: Record<string, unknown>; content?: DocNode[]; [key: string]: unknown };

const isTask = (n: DocNode) => n.type === "taskItem";

const isChecked = (n: DocNode) => n.attrs?.checked === true;

function walk(node: DocNode, visit: (n: DocNode) => void) {
  visit(node);

  for (const child of node.content ?? []) {
    walk(child, visit);
  }
}

/** Checked and total task items in a note body (nested ones too); null when it has none. */
export function taskProgress(content: string): { done: number; total: number } | null {
  let doc: DocNode;

  try {
    doc = JSON.parse(content) as DocNode;
  } catch {
    return null;
  }

  let done = 0;

  let total = 0;

  walk(doc, (n) => {
    if (isTask(n)) {
      total++;

      done += Number(isChecked(n));
    }
  });

  return total === 0 ? null : { done, total };
}

function mapTree(node: DocNode, change: (n: DocNode) => DocNode): DocNode {
  const changed = change(node);

  return changed.content ? { ...changed, content: changed.content.map((c) => mapTree(c, change)) } : changed;
}

/** Every task unchecked, for a list used again (shopping, packing). */
export function uncheckAll(doc: DocNode): DocNode {
  return mapTree(doc, (n) => (isTask(n) && isChecked(n) ? { ...n, attrs: { ...n.attrs, checked: false } } : n));
}

/** In every checklist, the checked tasks move below the open ones; each group keeps its order. */
export function sinkChecked(doc: DocNode): DocNode {
  return mapTree(doc, (n) =>
    n.type === "taskList" && n.content
      ? { ...n, content: [...n.content.filter((c) => !isChecked(c)), ...n.content.filter(isChecked)] }
      : n,
  );
}
