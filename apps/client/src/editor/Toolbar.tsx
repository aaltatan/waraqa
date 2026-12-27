import { useEffect, useState, type ReactNode } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { colorHex, EXTRA_COLORS, FONT_SIZES, FONTS, PALETTE_NAMES, readableTextColor } from "../features/notes/colors";
import type { Note, NotePatch } from "../features/notes/notes";
import { changeNote } from "../features/notes/undo";
import { useSettings, useT } from "../features/settings/settings";
import type { Key } from "../i18n";
import { Icon, type IconName } from "../lib/Icon";
import { ALIGNS, applyBlockStyle, blockStyleAt, DEFAULT_LINE_HEIGHT, LINE_HEIGHTS } from "./blockStyle";
import { isMobile } from "../lib/platform";
import { pickImage } from "./image";
import { insertSum, sumAbove } from "./tableSum";

const HIGHLIGHT = "#fcd34d";

// Compact on a desktop note; finger-sized on a phone, where the row scrolls sideways instead of wrapping.
const SIZE = isMobile ? "h-10 min-w-10 text-base" : "h-6 min-w-5 text-xs";

const ROW = isMobile ? "flex-nowrap overflow-x-auto" : "flex-wrap";

/** Compact formatting bar shown at the bottom of a focused note, with the note's color and font. */
export function Toolbar({
  editor,
  note,
  onPreview,
}: {
  editor: Editor;
  note: Note;
  /** Hovering a color swatch shows that color on the note (null: back to the note's own). */
  onPreview?: (color: string | null) => void;
}) {
  const t = useT();

  const dark = useSettings((s) => s.dark);

  const palette = useSettings((s) => s.prefs.palette);

  const [linkOpen, setLinkOpen] = useState(false);

  const [styleOpen, setStyleOpen] = useState(false);

  // The color row can close (or the bar hide) under the mouse, with no mouseleave to end the preview.
  useEffect(() => {
    if (!styleOpen) {
      return;
    }

    return () => onPreview?.(null);
  }, [styleOpen, onPreview]);

  const set = (patch: NotePatch) => void changeNote(note, patch);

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
      table: e.isActive("table"),
      canSum: sumAbove(e.state) !== null,
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
      color: (e.getAttributes("textStyle").color as string | undefined) ?? "#000000",
      ...blockStyleAt(e.state),
    }),
  });

  // One button cycles start → center → end → justify, showing the current alignment.
  const nextAlign = ALIGNS[(ALIGNS.indexOf(active.textAlign) + 1) % ALIGNS.length];

  const alignIcon = `align${active.textAlign[0].toUpperCase()}${active.textAlign.slice(1)}` as IconName;

  const chain = () => editor.chain().focus();

  const button = (label: ReactNode, title: Key, on: boolean, run: () => void, className = "", disabled = false) => (
    <button
      type="button"
      disabled={disabled}
      title={t(title)}
      aria-label={t(title)}
      aria-pressed={on}
      // Keep the editor selection: a mousedown on the button would otherwise blur it.
      onMouseDown={(e) => e.preventDefault()}
      onClick={run}
      className={`inline-flex shrink-0 items-center justify-center rounded px-0.5 leading-none hover:bg-current/15 disabled:opacity-40 disabled:hover:bg-transparent ${SIZE} ${on ? "bg-current/25" : ""} ${className}`}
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
          className={`min-w-0 flex-1 rounded bg-white/60 px-1 text-black outline-none focus-visible:ring-2 focus-visible:ring-black/40 ${SIZE}`}
        />

        <button type="submit" className={`rounded px-1 hover:bg-current/15 ${SIZE}`}>
          {t("fmt.linkApply")}
        </button>

        {/* A phone has no Esc key. */}
        <button
          type="button"
          title={t("confirm.cancel")}
          aria-label={t("confirm.cancel")}
          onClick={() => setLinkOpen(false)}
          className={`inline-flex items-center justify-center rounded hover:bg-current/15 ${SIZE}`}
        >
          <Icon name="close" className={isMobile ? "size-5" : "size-3.5"} />
        </button>
      </form>
    );
  }

  const swatch = `${isMobile ? "size-8" : "size-5"} shrink-0 rounded-full border border-black/25 aria-pressed:ring-2 aria-pressed:ring-black/60`;

  // Desktop: a bare text button like the rest of the row; options keep black on white so they stay readable on dark notes.
  const select = isMobile
    ? "h-10 min-w-0 shrink-0 cursor-pointer rounded bg-white/60 px-0.5 text-base text-black hover:bg-white/85"
    : "h-6 min-w-0 shrink-0 cursor-pointer appearance-none truncate rounded bg-transparent px-1 text-xs outline-none hover:bg-current/15 focus-visible:ring-1 focus-visible:ring-current [&_option]:bg-white [&_option]:text-black";

  const iconSize = isMobile ? "size-5" : "size-3.5";

  if (styleOpen) {
    return (
      <div
        className={`flex shrink-0 items-center gap-1 px-2 pb-1 print:hidden ${isMobile ? "flex-wrap gap-2 py-1" : "flex-wrap"}`}
      >
        {PALETTE_NAMES.map((name) => (
          <button
            key={name}
            type="button"
            title={t(`color.${name}`)}
            aria-label={t(`color.${name}`)}
            aria-pressed={note.color === name}
            onClick={() => set({ color: name })}
            onMouseEnter={() => onPreview?.(name)}
            onMouseLeave={() => onPreview?.(null)}
            className={swatch}
            style={{ backgroundColor: colorHex(name, dark, palette) }}
          />
        ))}

        {EXTRA_COLORS.map((hex) => (
          <button
            key={hex}
            type="button"
            title={hex}
            aria-label={hex}
            aria-pressed={note.color === hex}
            onClick={() => set({ color: hex })}
            onMouseEnter={() => onPreview?.(hex)}
            onMouseLeave={() => onPreview?.(null)}
            className={swatch}
            style={{ backgroundColor: hex }}
          />
        ))}

        <label
          title={t("note.customColor")}
          className={`relative overflow-hidden ${swatch}`}
          style={{ background: "conic-gradient(red, yellow, lime, aqua, blue, magenta, red)" }}
        >
          <input
            type="color"
            aria-label={t("note.customColor")}
            value={colorHex(note.color, false, palette)}
            onChange={(e) => set({ color: e.target.value })}
            className="absolute inset-0 cursor-pointer opacity-0"
          />
        </label>

        <span className="ms-1 text-xs opacity-70">{t("note.textColor")}</span>

        <button
          type="button"
          aria-pressed={note.text_color === null}
          onClick={() => set({ text_color: null })}
          className={`rounded hover:bg-current/15 aria-pressed:bg-current/25 ${isMobile ? "h-10 px-2 text-base" : "h-6 px-1 text-xs"}`}
        >
          {t("note.auto")}
        </button>

        <input
          type="color"
          aria-label={t("note.textColor")}
          value={note.text_color ?? readableTextColor(colorHex(note.color, dark, palette))}
          onChange={(e) => set({ text_color: e.target.value })}
          className={`cursor-pointer ${isMobile ? "h-10 w-12" : "h-5 w-7"}`}
        />

        <button
          type="button"
          title={t("note.back")}
          aria-label={t("note.back")}
          onClick={() => setStyleOpen(false)}
          className={`ms-auto inline-flex items-center justify-center rounded px-1.5 hover:bg-current/15 ${SIZE}`}
        >
          <Icon name="check" className={iconSize} />
        </button>
      </div>
    );
  }

  return (
    <div className={`flex shrink-0 items-center px-1 pb-1 print:hidden ${ROW}`}>
      {button(<Icon name="undo" className={iconSize} />, "fmt.undo", false, () => chain().undo().run(), "", !active.canUndo)}
      {button(<Icon name="redo" className={iconSize} />, "fmt.redo", false, () => chain().redo().run(), "", !active.canRedo)}
      {button("B", "fmt.bold", active.bold, () => chain().toggleBold().run(), "font-bold")}
      {button("I", "fmt.italic", active.italic, () => chain().toggleItalic().run(), "italic")}
      {button("U", "fmt.underline", active.underline, () => chain().toggleUnderline().run(), "underline")}
      {button("S", "fmt.strike", active.strike, () => chain().toggleStrike().run(), "line-through")}
      {button("H", "fmt.heading", active.heading, () => chain().toggleHeading({ level: 2 }).run(), "font-bold")}
      {button(<Icon name="highlight" className={iconSize} />, "fmt.highlight", active.highlight, () =>
        chain().toggleHighlight({ color: HIGHLIGHT }).run(),
      )}

      <label
        title={t("fmt.textColor")}
        className={`relative flex shrink-0 cursor-pointer items-center justify-center rounded font-bold hover:bg-current/15 ${SIZE}`}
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

      {button(<Icon name={alignIcon} className={iconSize} />, `fmt.align.${nextAlign}`, false, () =>
        chain()
          .command(({ tr }) => applyBlockStyle(tr, { textAlign: nextAlign }))
          .run(),
      )}

      {button(<Icon name="list" className={iconSize} />, "fmt.bulletList", active.bulletList, () =>
        chain().toggleBulletList().run(),
      )}
      {button(<Icon name="listOrdered" className={iconSize} />, "fmt.orderedList", active.orderedList, () =>
        chain().toggleOrderedList().run(),
      )}
      {button(<Icon name="checklist" className={iconSize} />, "fmt.taskList", active.taskList, () =>
        chain().toggleTaskList().run(),
      )}
      {button(<Icon name="link" className={iconSize} />, "fmt.link", active.link, () => {
        setHref((editor.getAttributes("link").href as string | undefined) ?? "");

        setLinkOpen(true);
      })}
      {button(<Icon name="image" className={iconSize} />, "image.title", false, pickImage)}
      {active.table &&
        button(<Icon name="sum" className={iconSize} />, "fmt.sum", false, () => insertSum(editor), "", !active.canSum)}

      <button
        type="button"
        title={t("note.style")}
        aria-label={t("note.style")}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setStyleOpen(true)}
        className={`flex shrink-0 items-center justify-center rounded hover:bg-current/15 ${SIZE}`}
      >
        <span className={swatch} style={{ backgroundColor: colorHex(note.color, dark, palette) }} />
      </button>

      <select
        title={t("note.font")}
        aria-label={t("note.font")}
        value={note.font_family}
        onChange={(e) => set({ font_family: e.target.value })}
        className={`${select} ${isMobile ? "max-w-24" : "max-w-16"}`}
      >
        {FONTS.map((f) => (
          <option key={f} value={f}>
            {f}
          </option>
        ))}
      </select>

      <select
        title={t("note.fontSize")}
        aria-label={t("note.fontSize")}
        value={note.font_size}
        onChange={(e) => set({ font_size: Number(e.target.value) })}
        className={select}
      >
        {FONT_SIZES.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>

      {/* Windows has this in the right-click text menu; a phone has no such menu. */}
      {isMobile && (
        <select
          title={t("fmt.lineHeight")}
          aria-label={t("fmt.lineHeight")}
          value={active.lineHeight}
          onChange={(e) =>
            chain()
              .command(({ tr }) => applyBlockStyle(tr, { lineHeight: e.target.value }))
              .run()
          }
          className={select}
        >
          {LINE_HEIGHTS.map((h) => (
            <option key={h} value={h}>
              {h === DEFAULT_LINE_HEIGHT ? t("fmt.lineHeight.default", { value: h }) : h}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
