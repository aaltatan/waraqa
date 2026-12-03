import { useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { useT } from "../features/settings/settings";
import type { Key } from "../i18n";

const HIGHLIGHT = "#fcd34d";

/** Compact formatting bar shown at the bottom of a focused note. */
export function Toolbar({ editor }: { editor: Editor }) {
  const t = useT();

  const [linkOpen, setLinkOpen] = useState(false);

  const [href, setHref] = useState("");

  const active = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      highlight: e.isActive("highlight"),
      heading: e.isActive("heading", { level: 2 }),
      bulletList: e.isActive("bulletList"),
      orderedList: e.isActive("orderedList"),
      taskList: e.isActive("taskList"),
      link: e.isActive("link"),
      color: (e.getAttributes("textStyle").color as string | undefined) ?? "#000000",
    }),
  });

  const chain = () => editor.chain().focus();

  const button = (label: string, title: Key, on: boolean, run: () => void, className = "") => (
    <button
      type="button"
      title={t(title)}
      aria-label={t(title)}
      aria-pressed={on}
      // Keep the editor selection: a mousedown on the button would otherwise blur it.
      onMouseDown={(e) => e.preventDefault()}
      onClick={run}
      className={`h-6 min-w-5 rounded px-0.5 text-xs leading-none hover:bg-black/10 ${on ? "bg-black/15" : ""} ${className}`}
    >
      {label}
    </button>
  );

  function applyLink() {
    if (href.trim()) {
      chain().extendMarkRange("link").setLink({ href: href.trim() }).run();
    } else {
      chain().extendMarkRange("link").unsetLink().run();
    }

    setLinkOpen(false);
  }

  if (linkOpen) {
    return (
      <form
        className="flex shrink-0 items-center gap-1 px-2 pb-1"
        onSubmit={(e) => {
          e.preventDefault();

          applyLink();
        }}
      >
        <input
          autoFocus
          dir="ltr"
          value={href}
          onChange={(e) => setHref(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && setLinkOpen(false)}
          placeholder="https://"
          className="h-6 min-w-0 flex-1 rounded bg-white/60 px-1 text-xs text-black outline-none"
        />

        <button type="submit" className="h-6 rounded px-1 text-xs hover:bg-black/10">
          {t("fmt.linkApply")}
        </button>
      </form>
    );
  }

  return (
    <div className="flex shrink-0 flex-wrap items-center px-1 pb-1 print:hidden">
      {button("B", "fmt.bold", active.bold, () => chain().toggleBold().run(), "font-bold")}
      {button("I", "fmt.italic", active.italic, () => chain().toggleItalic().run(), "italic")}
      {button("U", "fmt.underline", active.underline, () => chain().toggleUnderline().run(), "underline")}
      {button("S", "fmt.strike", active.strike, () => chain().toggleStrike().run(), "line-through")}
      {button("H", "fmt.heading", active.heading, () => chain().toggleHeading({ level: 2 }).run(), "font-bold")}
      {button("▍", "fmt.highlight", active.highlight, () => chain().toggleHighlight({ color: HIGHLIGHT }).run())}

      <label
        title={t("fmt.textColor")}
        className="relative flex h-6 min-w-5 cursor-pointer items-center justify-center rounded text-xs font-bold hover:bg-black/10"
        onMouseDown={(e) => e.preventDefault()}
      >
        <span style={{ borderBottom: `3px solid ${active.color}` }}>A</span>

        <input
          type="color"
          aria-label={t("fmt.textColor")}
          value={active.color}
          onChange={(e) => chain().setColor(e.target.value).run()}
          className="absolute inset-0 cursor-pointer opacity-0"
        />
      </label>

      {button("•", "fmt.bulletList", active.bulletList, () => chain().toggleBulletList().run())}
      {button("1.", "fmt.orderedList", active.orderedList, () => chain().toggleOrderedList().run())}
      {button("☑", "fmt.taskList", active.taskList, () => chain().toggleTaskList().run())}
      {button("↗", "fmt.link", active.link, () => {
        setHref((editor.getAttributes("link").href as string | undefined) ?? "");

        setLinkOpen(true);
      })}
    </div>
  );
}
