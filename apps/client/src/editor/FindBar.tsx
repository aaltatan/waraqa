import { useEffect, useRef, useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { useT } from "../features/settings/settings";
import { findMatches, setFindHighlight } from "./find";

type Props = {
  editor: Editor;
  /** Show the replace row too (Ctrl+H). */
  replace: boolean;
  /** Changes each time Ctrl+F / Ctrl+H is pressed, to focus the find box again. */
  focusKey: number;
  onClose: () => void;
};

/** VS Code-style find (and replace) for one note: Enter / F3 next, Shift+Enter / Shift+F3 previous, Esc closes. */
export function FindBar({ editor, replace, focusKey, onClose }: Props) {
  const t = useT();

  const input = useRef<HTMLInputElement>(null);

  // Starts from the selected text, like VS Code.
  const [query, setQuery] = useState(() => {
    const { from, to } = editor.state.selection;

    const text = editor.state.doc.textBetween(from, to);

    return text.includes("\n") ? "" : text;
  });

  const [replacement, setReplacement] = useState("");

  const [index, setIndex] = useState(0);

  const matches = useEditorState({ editor, selector: ({ editor: e }) => findMatches(e.state.doc, query) });

  const current = matches.length ? Math.min(index, matches.length - 1) : -1;

  useEffect(() => {
    input.current?.select();
  }, [focusKey]);

  useEffect(() => {
    setFindHighlight(editor, query, current);
  }, [editor, query, current]);

  useEffect(() => () => setFindHighlight(editor, "", -1), [editor]);

  function go(step: number) {
    if (!matches.length) {
      return;
    }

    const next = (current + step + matches.length) % matches.length;

    setIndex(next);

    const m = matches[next];

    if (m) {
      editor.chain().setTextSelection(m).scrollIntoView().run();
    }
  }

  function replaceOne() {
    const m = matches[current];

    if (m) {
      editor.view.dispatch(editor.state.tr.insertText(replacement, m.from, m.to));
    }
  }

  function replaceAll() {
    const tr = editor.state.tr;

    // Last to first, so earlier positions stay valid.
    for (const m of [...matches].reverse()) {
      tr.insertText(replacement, m.from, m.to);
    }

    editor.view.dispatch(tr);
  }

  function close() {
    onClose();

    const m = matches[current];

    // Leave the cursor on the match, like VS Code.
    editor
      .chain()
      .focus()
      .setTextSelection(m ?? editor.state.selection)
      .run();
  }

  const onKey = (e: React.KeyboardEvent, enter: () => void) => {
    if (e.key === "Escape") {
      e.preventDefault();

      close();
    } else if (e.key === "Enter" || e.key === "F3") {
      e.preventDefault();

      if (e.key === "Enter" && !e.shiftKey) {
        enter();
      } else {
        go(e.shiftKey ? -1 : 1);
      }
    }
  };

  const field = "h-6 min-w-0 flex-1 rounded bg-white/60 px-1 text-xs text-black outline-none";

  const button = "h-6 shrink-0 rounded px-1.5 text-xs hover:bg-black/10 disabled:opacity-40";

  return (
    <div className="shrink-0 space-y-1 px-2 py-1 print:hidden">
      <div className="flex items-center gap-1">
        <input
          ref={input}
          dir="auto"
          value={query}
          placeholder={t("find.placeholder")}
          aria-label={t("find.placeholder")}
          onChange={(e) => {
            setQuery(e.target.value);

            setIndex(0);
          }}
          onKeyDown={(e) => onKey(e, () => go(1))}
          className={field}
        />

        <span className="shrink-0 text-xs opacity-70" role="status">
          {query && (matches.length ? t("find.count", { n: current + 1, total: matches.length }) : t("find.none"))}
        </span>

        <button
          type="button"
          title={t("find.prev")}
          aria-label={t("find.prev")}
          onClick={() => go(-1)}
          className={button}
        >
          ↑
        </button>

        <button
          type="button"
          title={t("find.next")}
          aria-label={t("find.next")}
          onClick={() => go(1)}
          className={button}
        >
          ↓
        </button>

        <button type="button" title={t("find.close")} aria-label={t("find.close")} onClick={close} className={button}>
          ✕
        </button>
      </div>

      {replace && (
        <div className="flex items-center gap-1">
          <input
            dir="auto"
            value={replacement}
            placeholder={t("find.replace")}
            aria-label={t("find.replace")}
            onChange={(e) => setReplacement(e.target.value)}
            onKeyDown={(e) => onKey(e, replaceOne)}
            className={field}
          />

          <button type="button" disabled={current < 0} onClick={replaceOne} className={button}>
            {t("find.replaceOne")}
          </button>

          <button type="button" disabled={current < 0} onClick={replaceAll} className={button}>
            {t("find.replaceAll")}
          </button>
        </div>
      )}
    </div>
  );
}
