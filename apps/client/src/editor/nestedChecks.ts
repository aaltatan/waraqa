import { Plugin, PluginKey, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Extension } from "@tiptap/react";

/**
 * Checking or unchecking a checklist item does the same to the items nested under it.
 * A checkbox click is one transaction with one step that changes the item's attributes in place.
 */
export function checkNested(trs: readonly Transaction[], oldState: EditorState, newState: EditorState) {
  const step = trs.length === 1 && trs[0].steps.length === 1 ? trs[0].steps[0] : null;

  const pos = step && "from" in step && typeof step.from === "number" ? step.from : null;

  if (pos === null) {
    return null;
  }

  const before = oldState.doc.nodeAt(pos);

  const after = newState.doc.nodeAt(pos);

  if (after?.type.name !== "taskItem" || before?.type.name !== "taskItem") {
    return null;
  }

  const checked = after.attrs.checked as boolean;

  if (before.attrs.checked === checked) {
    return null;
  }

  const tr = newState.tr;

  after.descendants((node, offset) => {
    if (node.type.name === "taskItem" && node.attrs.checked !== checked) {
      // Same size, so later positions don't move.
      tr.setNodeMarkup(pos + 1 + offset, undefined, { ...node.attrs, checked });
    }
  });

  return tr.docChanged ? tr : null;
}

export const NestedChecks = Extension.create({
  name: "nestedChecks",
  addProseMirrorPlugins() {
    return [new Plugin({ key: new PluginKey("nestedChecks"), appendTransaction: checkNested })];
  },
});
