import type { Transaction } from "@tiptap/pm/state";
import { Extension } from "@tiptap/react";

/** Logical alignments: "start" and "end" follow each paragraph's own direction, so Arabic and English both work. */
export const ALIGNS = ["start", "center", "end", "justify"] as const;

export type Align = (typeof ALIGNS)[number];

/** Line spacing choices; 1.5 is the editor's own line height, so it's stored as "no value". */
export const LINE_HEIGHTS = ["1", "1.15", "1.5", "2"] as const;

export const DEFAULT_LINE_HEIGHT = "1.5";

const TYPES = ["paragraph", "heading"];

export type BlockStyle = { textAlign?: Align; lineHeight?: string };

/**
 * Alignment and line spacing per paragraph or heading. Defaults are left out of the saved content
 * (null), so notes that never use them keep the same JSON, and older app versions just drop the
 * attributes they don't know.
 */
export const BlockStyleAttrs = Extension.create({
  name: "blockStyle",
  addGlobalAttributes() {
    return [
      {
        types: TYPES,
        attributes: {
          textAlign: {
            default: null,
            parseHTML: (el) => ALIGNS.find((a) => a !== "start" && a === el.style.textAlign) ?? null,
            renderHTML: (attrs) => (attrs.textAlign ? { style: `text-align: ${String(attrs.textAlign)}` } : {}),
          },
          lineHeight: {
            default: null,
            parseHTML: (el) => LINE_HEIGHTS.find((h) => h !== DEFAULT_LINE_HEIGHT && h === el.style.lineHeight) ?? null,
            renderHTML: (attrs) => (attrs.lineHeight ? { style: `line-height: ${String(attrs.lineHeight)}` } : {}),
          },
        },
      },
    ];
  },
});

/** Applies the style to every paragraph and heading the selection touches; use as `chain().command(({ tr }) => …)`. */
export function applyBlockStyle(tr: Transaction, style: BlockStyle) {
  const attrs = {
    ...(style.textAlign && { textAlign: style.textAlign === "start" ? null : style.textAlign }),
    ...(style.lineHeight && { lineHeight: style.lineHeight === DEFAULT_LINE_HEIGHT ? null : style.lineHeight }),
  };

  for (const { $from, $to } of tr.selection.ranges) {
    // Same-size markup changes, so positions stay valid while walking.
    tr.doc.nodesBetween($from.pos, $to.pos, (node, pos) => {
      if (TYPES.includes(node.type.name)) {
        tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs });
      }
    });
  }

  return true;
}

/** The style of the block the cursor is in (code blocks and other nodes count as the defaults). */
export function blockStyleAt(tr: Pick<Transaction, "selection">): { textAlign: Align; lineHeight: string } {
  const attrs = tr.selection.$from.parent.attrs;

  return {
    textAlign: (attrs.textAlign as Align | null | undefined) ?? "start",
    lineHeight: (attrs.lineHeight as string | null | undefined) ?? DEFAULT_LINE_HEIGHT,
  };
}
