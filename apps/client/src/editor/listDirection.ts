import type { Node } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { Extension } from "@tiptap/react";

const RTL = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;

/** Direction of the first strong (letter) character, like `dir="auto"`; null when there is none yet. */
export function textDir(text: string): "rtl" | "ltr" | null {
  const first = /\p{L}/u.exec(text);

  if (!first) {
    return null;
  }

  return RTL.test(first[0]) ? "rtl" : "ltr";
}

/** Each list/checklist item's `dir`, taken from its own first paragraph (an empty item keeps the one before it). */
export function listItemDirs(doc: Node): { pos: number; end: number; dir: "rtl" | "ltr" }[] {
  const out: { pos: number; end: number; dir: "rtl" | "ltr" }[] = [];

  let last: "rtl" | "ltr" | null = null;

  doc.descendants((node, pos) => {
    if (node.type.name !== "listItem" && node.type.name !== "taskItem") {
      return true;
    }

    const dir = textDir(node.firstChild?.textContent ?? "") ?? last;

    if (dir) {
      last = dir;

      out.push({ pos, end: pos + node.nodeSize, dir });
    }

    return true;
  });

  return out;
}

/**
 * Every node renders `dir="auto"`, and `dir="auto"` skips children that have their own `dir`, so an
 * `<li>` would never see its paragraph's text and stays LTR: bullets, numbers and checkboxes land on
 * the wrong side for Arabic. Set the item's direction from its first paragraph instead (updates as you type).
 */
export const ListDirection = Extension.create({
  name: "listDirection",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("listDirection"),
        props: {
          decorations: (state) =>
            DecorationSet.create(
              state.doc,
              // data-dir, not dir: TaskItem's node view rewrites `dir` on every update (index.css applies it).
              listItemDirs(state.doc).map((x) => Decoration.node(x.pos, x.end, { "data-dir": x.dir })),
            ),
        },
      }),
    ];
  },
});
