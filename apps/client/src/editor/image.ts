import type { Node as PMNode } from "@tiptap/pm/model";
import { NodeSelection, Plugin, TextSelection } from "@tiptap/pm/state";
import { mergeAttributes, Node, type Editor } from "@tiptap/react";
import { create } from "zustand";

/**
 * Images live inside the note's body as data URLs (ADR 0022), so every edit syncs them again: keep the
 * total per note (in data URL characters) well below what makes that slow.
 */
export const MAX_IMAGE_BYTES = 1_500_000;

/** Longest side in pixels; 0 keeps the original size. */
export const IMAGE_SIZES = { small: 640, medium: 1024, large: 1600, original: 0 } as const;

export const IMAGE_QUALITIES = { low: 0.5, medium: 0.7, high: 0.85 } as const;

const MIN_WIDTH = 32;

/** The image file waiting for its size and quality in ImageDialog. */
export const useImageFile = create<{ file: File | null }>(() => ({ file: null }));

/** Asks for an image file, then opens ImageDialog. */
export function pickImage() {
  const input = document.createElement("input");

  input.type = "file";

  input.accept = "image/*";

  input.onchange = () => useImageFile.setState({ file: input.files?.[0] ?? null });

  input.click();
}

/** Only pictures stored in the note: a pasted page or an imported backup must not load files from the web. */
const isStored = (src: unknown): src is string => typeof src === "string" && src.startsWith("data:image/");

/** `width` × `height` scaled down so the longest side is at most `max` (0: no limit); never enlarged. */
export function fitSize(width: number, height: number, max: number) {
  const scale = max === 0 ? 1 : Math.min(1, max / Math.max(width, height));

  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** What the note's images take, in data URL characters. */
export function imageBytes(doc: PMNode) {
  let total = 0;

  doc.descendants((node) => {
    if (node.type.name === "image") {
      total += String(node.attrs.src).length;
    }
  });

  return total;
}

/** The picture as a WebP data URL. Drawing it again also drops the photo's metadata, such as its location. */
export async function compressImage(file: Blob, max: number, quality: number) {
  const bitmap = await createImageBitmap(file);

  const size = fitSize(bitmap.width, bitmap.height, max);

  const canvas = document.createElement("canvas");

  canvas.width = size.width;

  canvas.height = size.height;

  const context = canvas.getContext("2d");

  if (!context) {
    throw new Error("no canvas");
  }

  context.imageSmoothingQuality = "high";

  context.drawImage(bitmap, 0, 0, size.width, size.height);

  bitmap.close();

  const src = canvas.toDataURL("image/webp", quality);

  // A picture too large for a canvas comes out as "data:,".
  if (!isStored(src)) {
    throw new Error("image too large");
  }

  return { src, ...size };
}

/** Puts a picture at the cursor, in place of any selected text. */
export function insertImage(editor: Editor, src: string, alt: string) {
  const { selection } = editor.state;

  // A selected picture (a click just below one selects it) stays: the new one goes after it.
  const at = selection instanceof NodeSelection ? selection.to : { from: selection.from, to: selection.to };

  editor
    .chain()
    .focus()
    .insertContentAt(at, { type: "image", attrs: { src, alt } })
    .command(({ tr }) => {
      // The insert selects the picture, and typing or pasting would then replace it: go to the line below.
      if (tr.selection instanceof NodeSelection) {
        const end = tr.selection.to;

        if (!tr.doc.resolve(end).nodeAfter?.isTextblock) {
          tr.insert(end, editor.schema.nodes.paragraph.create());
        }

        tr.setSelection(TextSelection.create(tr.doc, end + 1));
      }

      return true;
    })
    .scrollIntoView()
    .run();
}

const imageIn = (data: DataTransfer | null) => Array.from(data?.files ?? []).find((f) => f.type.startsWith("image/"));

/** A picture in the note, resized by dragging its corner. Pasting or dropping an image file opens ImageDialog. */
export const NoteImage = Node.create({
  name: "image",
  group: "block",
  atom: true,
  draggable: true,

  addAttributes() {
    return {
      src: { default: null },
      alt: { default: "" },
      /** Shown width in CSS px; null is the picture's own. The note's width always limits it. */
      width: {
        default: null,
        parseHTML: (el) => Number(el.getAttribute("width")) || null,
      },
    };
  },

  parseHTML() {
    return [{ tag: 'img[src^="data:image/"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["img", mergeAttributes(HTMLAttributes)];
  },

  // Also makes a note with only a picture count as not empty (previews, history).
  renderText({ node }) {
    return `🖼 ${String(node.attrs.alt)}`.trim();
  },

  // Not TipTap's ResizableNodeView: as of 3.35 it never saves a resize done by touch.
  addNodeView() {
    return ({ node, editor, getPos }) => {
      let current = node;

      const dom = document.createElement("div");

      dom.className = "note-image";

      // A picture has no text for the editor's dir="auto" to go by, so it starts on the side of the app's language.
      dom.dir = document.documentElement.dir;

      const img = document.createElement("img");

      const handle = document.createElement("span");

      handle.className = "note-image-handle";

      dom.append(img, handle);

      const show = () => {
        const { src, alt, width } = current.attrs;

        if (isStored(src) && img.src !== src) {
          img.src = src;
        }

        img.alt = String(alt);

        img.style.width = typeof width === "number" ? `${width}px` : "";
      };

      show();

      handle.addEventListener("pointerdown", (down) => {
        if (!editor.isEditable || down.button !== 0) {
          return;
        }

        down.preventDefault();

        handle.setPointerCapture(down.pointerId);

        const start = img.offsetWidth;

        // The handle is at the inline end: the left corner in a right-to-left layout.
        const sign = getComputedStyle(dom).direction === "rtl" ? -1 : 1;

        const room = dom.parentElement?.clientWidth ?? Infinity;

        let width = start;

        const drag = new AbortController();

        const { signal } = drag;

        handle.addEventListener(
          "pointermove",
          (move) => {
            width = Math.round(Math.min(room, Math.max(MIN_WIDTH, start + sign * (move.clientX - down.clientX))));

            img.style.width = `${width}px`;
          },
          { signal },
        );

        handle.addEventListener(
          "pointerup",
          () => {
            drag.abort();

            const pos = getPos();

            if (width !== start && pos !== undefined) {
              editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, "width", width));
            }
          },
          { signal },
        );

        handle.addEventListener(
          "pointercancel",
          () => {
            drag.abort();

            show();
          },
          { signal },
        );
      });

      return {
        dom,
        update: (next) => {
          if (next.type !== current.type) {
            return false;
          }

          current = next;

          show();

          return true;
        },
        stopEvent: (event) => event.target === handle,
      };
    };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handlePaste: (_view, event) => {
            const file = imageIn(event.clipboardData);

            // Word and Excel put a picture of the copied text next to the text: paste the text.
            if (!file || event.clipboardData?.getData("text/plain")) {
              return false;
            }

            useImageFile.setState({ file });

            return true;
          },
          handleDrop: (view, event) => {
            const file = imageIn(event.dataTransfer);

            // Moving a picture inside the note also carries it as a file.
            if (!file || view.dragging) {
              return false;
            }

            event.preventDefault();

            const at = view.posAtCoords({ left: event.clientX, top: event.clientY });

            if (at) {
              view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(at.pos))));
            }

            useImageFile.setState({ file });

            return true;
          },
        },
      }),
    ];
  },
});
