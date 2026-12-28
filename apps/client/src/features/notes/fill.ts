import type { Node } from "@tiptap/pm/model";
import type { EditorState } from "@tiptap/pm/state";

/** A placeholder to ask for, and what its field starts with. */
export type Field = { name: string; initial: string };

/** {{name}} or {{name=default}}: letters of any language (with their marks), digits, spaces, _ and -. */
const PLACEHOLDER =
  /\{\{[ \t]*([\p{L}\p{N}_-](?:[\p{L}\p{M}\p{N}_ -]*[\p{L}\p{M}\p{N}_-])?)[ \t]*(?:=([^{}\n]*))?\}\}/gu;

/** Each placeholder once, in order of appearance. `today` prefills {{today}} unless it has its own default. */
export function findFields(text: string, today: string): Field[] {
  const fields = new Map<string, string>();

  for (const [, name = "", initial = ""] of text.matchAll(PLACEHOLDER)) {
    fields.set(name, fields.get(name) || initial.trim());
  }

  return [...fields].map(([name, initial]) => ({ name, initial: initial || (name === "today" ? today : "") }));
}

/** `text` with each placeholder replaced; one with no value, or an empty one, stays as written. */
export function fillFields(text: string, values: ReadonlyMap<string, string>): string {
  // A function, so a $ in a value is plain text.
  return text.replace(PLACEHOLDER, (written: string, name: string) => values.get(name) || written);
}

function lines(node: Node): string[] {
  // One line per row, so Excel puts the cells in columns. A single cell, such as text selected inside
  // one, has no columns to keep, so it keeps its lines.
  if (node.type.name === "tableRow" && node.childCount > 1) {
    return [node.children.map((cell) => lines(cell).join(" ").replace(/\n/g, " ")).join("\t")];
  }

  if (node.isTextblock) {
    return [node.textBetween(0, node.content.size, "", (leaf) => (leaf.type.name === "hardBreak" ? "\n" : ""))];
  }

  return node.children.flatMap(lines);
}

/** Without the line breaks at the end: the editor keeps an empty line after a code block. */
const plain = (nodes: readonly Node[]) => nodes.flatMap(lines).join("\n").replace(/\n+$/, "");

/** The selection as plain text, or the whole note when the selection holds no text. */
export function textToFill(state: EditorState): string {
  const selected = plain(state.selection.content().content.content);

  return selected.trim() ? selected : plain(state.doc.children);
}
