import type { Node } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { Extension, getMarkRange } from "@tiptap/react";
import type { Key } from "../i18n";

type Box = { left: number; top: number; right: number; bottom: number };

/** Space between the popup and the word, and between the popup and the note's sides. */
const GAP = 4;

/** How long the mouse rests on a word before the popup opens, and may be off it before it closes. */
const HOVER_MS = 200;

const COPIED_MS = 1000;

/** The whole `backtick` text around a position, or null when there is none. */
export function codeAt(doc: Node, pos: number): { from: number; text: string } | null {
  const range = getMarkRange(doc.resolve(pos), doc.type.schema.marks.code);

  return range ? { from: range.from, text: doc.textBetween(range.from, range.to, "\n", "\n") } : null;
}

/** Above the word, or below it when there is no room; always inside `area` (the note's text area). */
export function popupPlace(word: Box, size: { width: number; height: number }, area: Box) {
  const left = Math.min((word.left + word.right - size.width) / 2, area.right - size.width - GAP);

  const above = word.top - size.height - GAP;

  return {
    left: Math.max(left, area.left + GAP),
    top: above >= area.top ? above : Math.min(word.bottom + GAP, area.bottom - size.height),
  };
}

/** The clipboard plugin is only loaded on Windows, so both platforms use the web view's own copy. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);

    return true;
  } catch {
    // Some Android web views refuse the call above; the older copy command still works there.
    const fill = (event: ClipboardEvent) => {
      event.clipboardData?.setData("text/plain", text);

      event.preventDefault();

      event.stopImmediatePropagation();
    };

    document.addEventListener("copy", fill, true);

    try {
      return document.execCommand("copy");
    } finally {
      document.removeEventListener("copy", fill, true);
    }
  }
}

/** The `backtick` word an event happened on; code blocks don't count. */
function codeElement(target: EventTarget | null): HTMLElement | null {
  const code = target instanceof Element ? target.closest<HTMLElement>("code") : null;

  return code?.closest("pre") ? null : code;
}

class CopyPopup {
  private button = document.createElement("button");

  private word: { element: HTMLElement; text: string } | null = null;

  private timer: ReturnType<typeof setTimeout> | undefined;

  private listeners = new AbortController();

  constructor(
    private view: EditorView,
    private text: (key: Key) => string,
  ) {
    const { button } = this;

    const { signal } = this.listeners;

    button.type = "button";

    button.className = "copy-popup";

    // Keeps the cursor and the focus in the note.
    button.addEventListener("mousedown", (event) => event.preventDefault());

    button.addEventListener("mouseenter", () => clearTimeout(this.timer));

    button.addEventListener("mouseleave", () => this.later(() => this.close()));

    button.addEventListener("click", () => void this.copy());

    view.dom.addEventListener("mouseover", (event) => this.onOver(event), { signal });

    view.dom.addEventListener("mouseout", (event) => this.onOut(event), { signal });

    view.dom.addEventListener("click", (event) => this.onClick(event), { signal });

    document.addEventListener(
      "pointerdown",
      (event) => {
        if (event.target !== button) {
          this.close();
        }
      },
      { signal, capture: true },
    );

    document.addEventListener("keydown", (event) => event.key === "Escape" && this.close(), { signal, capture: true });

    // Follows the word: on a phone, tapping it opens the keyboard, which scrolls and resizes the note.
    document.addEventListener("scroll", () => this.place(), { signal, capture: true });

    window.addEventListener("resize", () => this.place(), { signal });
  }

  /** Opens when the cursor moves into a word; any change to the text (typing, sync) closes. */
  update(view: EditorView, before: EditorView["state"]) {
    const { doc, selection } = view.state;

    if (!doc.eq(before.doc)) {
      this.close();

      return;
    }

    if (selection.eq(before.selection)) {
      return;
    }

    const found = selection.empty ? codeAt(doc, selection.from) : null;

    // Just inside the word: its start can also belong to the text before it.
    const dom = found && view.domAtPos(found.from + 1).node;

    const element = codeElement(dom instanceof Element ? dom : (dom?.parentElement ?? null));

    if (element) {
      this.open(element);
    } else {
      this.close();
    }
  }

  destroy() {
    this.close();

    this.listeners.abort();
  }

  private later(run: () => void, ms = HOVER_MS) {
    clearTimeout(this.timer);

    this.timer = setTimeout(run, ms);
  }

  private onOver(event: MouseEvent) {
    const element = codeElement(event.target);

    if (!element || event.buttons !== 0) {
      return;
    }

    if (element === this.word?.element) {
      clearTimeout(this.timer);
    } else {
      this.later(() => this.open(element));
    }
  }

  private onOut(event: MouseEvent) {
    const element = codeElement(event.target);

    // Moving between parts of the same word (a search match, for example) isn't leaving it.
    if (element && codeElement(event.relatedTarget) !== element) {
      this.later(() => this.close());
    }
  }

  private onClick(event: MouseEvent) {
    const element = codeElement(event.target);

    // Ctrl+click and Alt+click add a cursor (multiCursor.ts); Shift+click selects.
    if (element && !event.ctrlKey && !event.altKey && !event.shiftKey) {
      this.open(element);
    }
  }

  private open(element: HTMLElement) {
    if (!element.isConnected || getSelection()?.isCollapsed === false) {
      return;
    }

    const found = codeAt(this.view.state.doc, this.view.posAtDOM(element, 0));

    if (!found) {
      return;
    }

    clearTimeout(this.timer);

    this.word = { element, text: found.text };

    this.label("edit.copy");
  }

  private close() {
    clearTimeout(this.timer);

    this.word = null;

    this.button.remove();
  }

  private label(key: Key) {
    this.button.textContent = this.text(key);

    // Adding it again while the mouse is on it would count as entering it and cancel the closing timer.
    if (!this.button.isConnected) {
      document.body.append(this.button);
    }

    this.place();
  }

  private place() {
    const area = this.view.dom.parentElement?.getBoundingClientRect();

    if (!this.word || !area) {
      return;
    }

    const word = this.word.element.getBoundingClientRect();

    // Scrolled out of sight, or the note was rolled up.
    if (!this.word.element.isConnected || word.bottom <= area.top || word.top >= area.bottom) {
      this.close();

      return;
    }

    const { left, top } = popupPlace(word, this.button.getBoundingClientRect(), area);

    this.button.style.left = `${left}px`;

    this.button.style.top = `${top}px`;
  }

  private async copy() {
    const { word } = this;

    if (!word) {
      return;
    }

    const copied = await copyText(word.text);

    // Closed, or opened on another word, in the meantime.
    if (this.word !== word) {
      return;
    }

    this.label(copied ? "edit.copied" : "edit.copyFailed");

    this.later(() => this.close(), COPIED_MS);
  }
}

/** A Copy button next to a `backtick` word when it's hovered, tapped, or holds the cursor (ADR 0023). */
export const CopyCode = Extension.create<{ text: (key: Key) => string }>({
  name: "copyCode",

  addOptions() {
    return { text: (key) => key };
  },

  addProseMirrorPlugins() {
    return [new Plugin({ view: (view) => new CopyPopup(view, this.options.text) })];
  },
});
