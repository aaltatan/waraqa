import { useEffect, useRef, useState, type MouseEvent } from "react";
import { emit, listen } from "@tauri-apps/api/event";
import { getCurrentWindow, LogicalSize, PhysicalSize } from "@tauri-apps/api/window";
import { isInTable } from "@tiptap/pm/tables";
import { EditorContent, type JSONContent } from "@tiptap/react";
import { readText } from "@tauri-apps/plugin-clipboard-manager";
import { ALIGNS, applyBlockStyle, blockStyleAt, DEFAULT_LINE_HEIGHT, LINE_HEIGHTS } from "../../editor/blockStyle";
import { changeCase, insertDateTime, pastePlain } from "../../editor/commands";
import { FindBar } from "../../editor/FindBar";
import { pickImage } from "../../editor/image";
import { fillCells } from "../../editor/tableFill";
import { isRtlTable } from "../../editor/tableKeys";
import { addTotalRow, insertSum, sumAbove } from "../../editor/tableSum";
import { ignoreKey, replaceWord, wordAt, type Word } from "../../editor/spelling";
import { Toolbar } from "../../editor/Toolbar";
import { useNoteEditor } from "../../editor/useNoteEditor";
import {
  archiveNote,
  FIT,
  Fit,
  hideOthers,
  locateNote,
  openFill,
  openNote,
  openRename,
  RENAME,
  Renamed,
  searchWeb,
  spellSuggest,
  trashNote,
} from "../../features/desktop/desktop";
import { acceleratorFromEvent } from "../../features/desktop/hotkeys";
import { getWindow, setWindow } from "../../features/desktop/noteWindows";
import { colorHex, FONT_SIZES, FONTS, PALETTE_NAMES, PAPERS, paperStyle, readableTextColor } from "../../features/notes/colors";
import { sinkChecked, taskProgress, uncheckAll, type DocNode } from "../../features/notes/checklist";
import { textToFill } from "../../features/notes/fill";
import { copyMarkdown, exportNote, sendNote } from "../../features/notes/markdown";
import { duplicateNote, getNote, type Note } from "../../features/notes/notes";
import { changeNote, recordNew, useUndoKeys } from "../../features/notes/undo";
import { ImageDialog } from "../../features/notes/ImageDialog";
import { LinkPicker } from "../../features/notes/LinkPicker";
import { openPalette } from "../../features/search/Palette";
import { TaskBadge } from "../../features/notes/TaskBadge";
import { showNoteInfo } from "../../features/notes/info";
import { saveAsTemplate } from "../../features/notes/templates";
import { ReminderBanner } from "../../features/reminders/ReminderEditor";
import { dueAt, getActiveReminder, type Reminder } from "../../features/reminders/reminders";
import { saveDevice, useSettings, useT } from "../../features/settings/settings";
import { ConflictBanner } from "../../features/sync/ConflictBanner";
import { CheckMenuItem, IconMenuItem, Menu, MenuItem as NativeMenuItem, PredefinedMenuItem, Submenu } from "@tauri-apps/api/menu";
import type { MenuItem } from "../../lib/ContextMenu";
import { onChange } from "../../lib/events";
import { Icon, type IconName } from "../../lib/Icon";
import { menuIcon } from "../../lib/menuIcon";
import { NoteMenu } from "./NoteMenu";

/** A menu command, or a submenu of them. */
type MenuEntry = Command | { label: string; icon: IconName; items: Command[] };

/** A command that `checked` gives a tick (the note's current color, font or size, or a setting that is on). */
type Command = MenuItem & { checked?: boolean };

/** Title bar height in logical px; must match TITLE_H in src-tauri/src/windows.rs. */
const TITLE_H = 32;

/** Insert symbol ▸ in the text menu; Windows' own emoji panel (Win+.) has the rest. */
const SYMBOLS = ["✓", "✗", "•", "→", "←", "★", "♥", "⚠", "☐", "☑", "😀", "👍", "🙏", "🎉", "📌", "📅", "⏰", "💡", "🔥", "✅"];

/** A minimized note's dot (logical px); must match DOT in windows.rs. */
const DOT = 36;

/** Transparent margin (logical px) around the note for its shadow; must match SHADOW in windows.rs. */
const SHADOW = 8;

/** The shadow margin in physical px, as saved geometry counts. */
const margin = async () => Math.round(SHADOW * (await getCurrentWindow().scaleFactor()));

/** Loads the note, then renders it; closes the window if the note is gone or trashed. */
export default function NoteWindow({ id }: { id: string }) {
  const [note, setNote] = useState<Note | null>(null);

  useEffect(() => {
    document.documentElement.classList.add("note");

    const load = async () => {
      const next = await getNote(id);

      // Also when another device trashed or archived it.
      if (!next || next.trashed_at !== null || next.archived_at !== null) {
        await getCurrentWindow().close();

        return;
      }

      setNote(next);
    };

    void load();

    const unlisten = onChange((c) => {
      const mine = c.id === id || c.ids?.includes(id) || (c.id === undefined && c.ids === undefined);

      if (c.type === "note" && mine) {
        void load();
      }
    });

    return () => void unlisten.then((f) => f());
  }, [id]);

  return note ? <NoteView note={note} /> : null;
}

function NoteView({ note }: { note: Note }) {
  const { id } = note;

  const t = useT();

  const win = getCurrentWindow();

  const fade = useSettings((s) => s.device.fadeUnfocused);

  const formatBar = useSettings((s) => s.device.formatBar);

  const shadow = useSettings((s) => s.device.noteShadow);

  const hoverButtons = useSettings((s) => s.device.hoverButtons);

  const showTitle = useSettings((s) => s.device.showTitle);

  const dark = useSettings((s) => s.dark);

  const palette = useSettings((s) => s.prefs.palette);

  const rounded = useSettings((s) => s.prefs.roundedNotes);

  const lang = useSettings((s) => s.prefs.language);

  const locked = note.locked === 1;

  // The title from this note's Rename window, saved here so Ctrl+Z in the note undoes it.
  useEffect(() => {
    const unlisten = listen(RENAME, (e) => {
      const renamed = Renamed.safeParse(e.payload);

      if (renamed.success && renamed.data.id === note.id) {
        void changeNote(note, { title: renamed.data.title });
      }
    });

    return () => void unlisten.then((stop) => stop());
  }, [note]);

  /** A color swatch under the mouse in the formatting bar (Toolbar): shown, not saved. */
  const [previewColor, setPreviewColor] = useState<string | null>(null);

  const rolled = useRef(false);

  // Minimized: the window shrinks to a dot of the note's color; double-click brings it back.
  const minimized = useRef(false);

  const [isMinimized, setIsMinimized] = useState(false);

  const expanded = useRef<PhysicalSize | null>(null);

  const dragFrom = useRef<{ x: number; y: number } | null>(null);

  const [isRolled, setIsRolled] = useState(false);

  const [onTop, setOnTop] = useState(false);

  const [opacity, setOpacity] = useState(1);

  const [focused, setFocused] = useState(document.hasFocus());

  const [menuOpen, setMenuOpen] = useState(false);

  // The find bar: null when closed; `at` changes on every Ctrl+F / Ctrl+H so the box takes focus again.
  const [find, setFind] = useState<{ replace: boolean; at: number } | null>(null);

  const [reminder, setReminder] = useState<Reminder | null>(null);

  // Set on load; the Rust scheduler's `reminder:due` event triggers the reload at the due time.
  const [isDue, setIsDue] = useState(false);

  /** Follows a link to another note. Archived notes can't go on the desktop. */
  const openLinked = async (target: string) => {
    const linked = await getNote(target);

    if (!linked || linked.trashed_at !== null || linked.archived_at !== null) {
      window.alert(t("link.gone"));

      return;
    }

    await openNote(target);
  };

  const { editor, save } = useNoteEditor(note, { onPick: openPalette, onOpen: (target) => void openLinked(target) });

  useUndoKeys();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    // Debounced geometry save; size is skipped while rolled so the row keeps the expanded size.
    // Snapping to edges happens in Rust while the note is dragged or resized (src-tauri/src/snap.rs).
    const saveGeometry = () => {
      clearTimeout(timer);

      timer = setTimeout(() => {
        void (async () => {
          const pos = await win.outerPosition();

          const size = await win.innerSize();

          // The row holds the note itself, without the shadow margin around it.
          const m = await margin();

          const at = { x: pos.x + m, y: pos.y + m };

          await setWindow(id, rolled.current || minimized.current ? at : { ...at, width: size.width - 2 * m, height: size.height - 2 * m });
        })();
      }, 300);
    };

    const loadReminder = () =>
      void getActiveReminder(id).then((r) => {
        setReminder(r);

        setIsDue(r !== null && dueAt(r) <= Date.now());
      });

    const unlisten = Promise.all([
      win.onMoved(saveGeometry),
      win.onResized(saveGeometry),
      win.onFocusChanged(({ payload }) => {
        setFocused(payload);

        if (payload) {
          // Only the manager window syncs: ask it to.
          void emit("sync:focus");
        } else {
          save.flush();
        }
      }),
      listen("reminder:due", loadReminder),
      onChange((c) => c.type === "reminder" && loadReminder()),
    ]);

    loadReminder();

    void Promise.all([getWindow(id), margin()]).then(([row, m]) => {
      if (!row) {
        return;
      }

      setOnTop(row.always_on_top);

      setOpacity(row.opacity);

      // Rust already sized the window rolled up or minimized; adopt that state and the saved expanded size.
      if ((row.rolled_up || row.minimized) && row.width !== null && row.height !== null) {
        expanded.current = new PhysicalSize(row.width + 2 * m, row.height + 2 * m);

        rolled.current = row.rolled_up;

        setIsRolled(row.rolled_up);

        minimized.current = row.minimized;

        setIsMinimized(row.minimized);
      }
    });

    return () => {
      clearTimeout(timer);

      save.flush();

      void unlisten.then((fns) => fns.forEach((f) => f()));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only: win and save are stable for this window
  }, [id]);

  async function setMinimized(next: boolean) {
    if (next === minimized.current) {
      return;
    }

    minimized.current = next;

    setIsMinimized(next);

    if (next) {
      // A rolled note already holds its expanded size.
      if (!rolled.current) {
        expanded.current = await win.innerSize();
      }

      await win.setMinSize(null);

      await win.setResizable(false);

      await win.setSize(new LogicalSize(DOT + 2 * SHADOW, DOT + 2 * SHADOW));
    } else if (rolled.current) {
      const width = expanded.current?.toLogical(await win.scaleFactor()).width ?? 260 + 2 * SHADOW;

      await win.setSize(new LogicalSize(width, TITLE_H + 2 * SHADOW));
    } else {
      // Resizable first: setSize is unreliable on a non-resizable window.
      await win.setResizable(true);

      if (expanded.current) {
        await win.setSize(expanded.current);
      }

      await win.setMinSize(new LogicalSize(160 + 2 * SHADOW, 120 + 2 * SHADOW));
    }

    await setWindow(id, { minimized: next });
  }

  async function setRolled(next: boolean) {
    // Anything that needs the note (find, rename, options) brings a minimized one back first.
    if (minimized.current) {
      await setMinimized(false);
    }

    if (next === rolled.current) {
      return;
    }

    if (next) {
      const size = await win.innerSize();

      expanded.current = size;

      rolled.current = true;

      // The 160×120 minimum would block collapsing to the title bar, so drop it while rolled.
      await win.setMinSize(null);

      await win.setResizable(false);

      await win.setSize(new LogicalSize(size.toLogical(await win.scaleFactor()).width, TITLE_H + 2 * SHADOW));
    } else {
      // Resizable first: setSize is unreliable on a non-resizable window.
      await win.setResizable(true);

      if (expanded.current) {
        await win.setSize(expanded.current);
      }

      await win.setMinSize(new LogicalSize(160 + 2 * SHADOW, 120 + 2 * SHADOW));

      rolled.current = false;
    }

    setIsRolled(next);

    await setWindow(id, { rolled_up: next });
  }

  async function toggleOnTop() {
    const next = !onTop;

    await win.setAlwaysOnTop(next);

    setOnTop(next);

    await setWindow(id, { always_on_top: next });
  }

  function changeOpacity(value: number) {
    setOpacity(value);

    void setWindow(id, { opacity: value });
  }

  /**
   * Fits the window to the text: the width to its longest line (unwrapped), the height so the whole
   * text shows without scrolling or empty space below it, or both (width first, so the height is
   * measured after the text re-wraps).
   */
  async function fitToContent(fitWidth: boolean, fitHeight: boolean) {
    if (rolled.current) {
      await setRolled(false);

      // Let React put the editor back before measuring it.
      await new Promise((r) => setTimeout(r, 50));
    }

    const page = editor?.view.dom;

    const box = page?.parentElement;

    if (!page || !box) {
      return;
    }

    let width = window.innerWidth;

    if (fitWidth) {
      // max-content lays every paragraph out on one line, so this is the longest line's width.
      page.style.setProperty("width", "max-content");

      const line = page.getBoundingClientRect().width;

      page.style.removeProperty("width");

      const padding = parseFloat(getComputedStyle(box).paddingLeft) + parseFloat(getComputedStyle(box).paddingRight);

      // shortcut: capped at 60% of the screen so one long paragraph doesn't make a screen-wide note.
      width = Math.ceil(
        Math.min(
          Math.max(window.innerWidth + line + padding - box.clientWidth, 160 + 2 * SHADOW),
          screen.availWidth * 0.6,
        ),
      );

      await win.setSize(new LogicalSize(width, window.innerHeight));

      if (!fitHeight) {
        return;
      }

      // Let the text re-wrap at the new width before measuring its height.
      await new Promise((r) => setTimeout(r, 100));
    }

    // The text's own height: .ProseMirror is stretched to fill the box, so measure to its last block.
    const last = page.lastElementChild;

    const bottom = last ? last.getBoundingClientRect().bottom + parseFloat(getComputedStyle(last).marginBottom) : 0;

    const text = last ? bottom - page.getBoundingClientRect().top : 0;

    const style = getComputedStyle(box);

    const wanted = text + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);

    const height = Math.min(
      Math.max(window.innerHeight + wanted - box.clientHeight, 120 + 2 * SHADOW),
      screen.availHeight,
    );

    await win.setSize(new LogicalSize(width, Math.ceil(height)));
  }

  // Double-click on a border: left/right fits the width, top/bottom the height, a corner both.
  useEffect(() => {
    // On this window only: a plain listen() also hears events sent to other notes.
    const unlisten = win.listen(FIT, (e) => {
      const fit = Fit.safeParse(e.payload);

      if (fit.success) {
        void fitToContent(...fit.data);
      }
    });

    return () => void unlisten.then((stop) => stop());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fitToContent reads only refs, win and the editor
  }, [editor]);

  async function close() {
    save.flush();

    await setWindow(id, { visible: false });

    await win.close();
  }

  const exportAs = (kind: "md" | "txt") => void exportNote(note, kind).catch((e: unknown) => window.alert(String(e)));

  // The note's commands: in the title bar's context menu (and the menu button), and as keyboard shortcuts.
  const openFind = (replace: boolean) => {
    void setRolled(false);

    setMenuOpen(false);

    setFind({ replace, at: Date.now() });
  };

  const toggleLock = () => void changeNote(note, { locked: locked ? 0 : 1 });

  const hasFields = note.fill_in === 1;

  const fillIn = () => editor && void openFill(id, t("fill.title"), textToFill(editor.state));

  const editing = !locked;

  // Rewritten through the editor, so they save (and undo) like typing.
  const rewrite = (change: (doc: DocNode) => DocNode) =>
    editor?.commands.setContent(change(editor.getJSON() as DocNode) as JSONContent);

  // In the note menu (Window) and in the text's right-click menu.
  const fits = [
    {
      label: t("note.fitContent"),
      icon: "fitHeight",
      shortcut: "Alt+Shift+F",
      onSelect: () => void fitToContent(false, true),
    },
    {
      label: t("note.fitWidth"),
      icon: "fitWidth",
      shortcut: "Alt+Shift+W",
      onSelect: () => void fitToContent(true, false),
    },
    {
      label: t("note.fitSize"),
      icon: "fitSize",
      shortcut: "Alt+Shift+Z",
      onSelect: () => void fitToContent(true, true),
    },
  ] satisfies MenuItem[];

  // The note menu, in groups (separators between them); a submenu holds rarer commands of one kind.
  const sections: MenuEntry[][] = [
    [
      { label: t("find.find"), icon: "search", shortcut: "Ctrl+F", onSelect: () => openFind(false) },
      ...(editing
        ? ([
            { label: t("find.findReplace"), icon: "search", shortcut: "Ctrl+H", onSelect: () => openFind(true) },
            {
              label: t("note.insertDate"),
              icon: "edit",
              shortcut: "Alt+Shift+D",
              onSelect: () => editor && insertDateTime(editor, lang),
            },
            {
              label: t("link.add"),
              icon: "link",
              onSelect: () => {
                void setRolled(false);

                setMenuOpen(false);

                openPalette();
              },
            },
          ] satisfies MenuEntry[])
        : []),
    ],
    [
      {
        label: t("note.rename"),
        icon: "edit",
        shortcut: "F2",
        onSelect: () => {
          void setRolled(false);

          void openRename(note.id, t("note.renameTitle"));
        },
      },
      {
        label: t("note.options"),
        icon: "folder",
        shortcut: "Alt+O",
        onSelect: () => {
          void setRolled(false);

          setMenuOpen(true);
        },
      },
      {
        label: note.pinned === 1 ? t("note.unpin") : t("note.pin"),
        icon: "pin",
        shortcut: "Alt+Shift+P",
        onSelect: () => void changeNote(note, { pinned: note.pinned === 1 ? 0 : 1 }),
      },
      {
        label: locked ? t("note.unlock") : t("note.lock"),
        icon: locked ? "unlock" : "lock",
        shortcut: "Alt+L",
        onSelect: toggleLock,
      },
      {
        label: t("fill.mark"),
        icon: "template",
        checked: hasFields,
        onSelect: () => void changeNote(note, { fill_in: hasFields ? 0 : 1 }),
      },
      ...(hasFields
        ? ([{ label: t("fill.open"), icon: "template", shortcut: "Alt+C", onSelect: fillIn }] satisfies MenuEntry[])
        : []),
      ...(editing
        ? ([
            {
              label: t("note.checklist"),
              icon: "checklist",
              items: [
                {
                  label: t("note.toChecklist"),
                  icon: "checklist",
                  shortcut: "Alt+Shift+L",
                  onSelect: () => editor?.chain().focus().selectAll().toggleTaskList().run(),
                },
                ...(taskProgress(note.content) !== null
                  ? ([
                      { label: t("note.uncheckAll"), icon: "checklist", onSelect: () => rewrite(uncheckAll) },
                      { label: t("note.sinkChecked"), icon: "checklist", onSelect: () => rewrite(sinkChecked) },
                    ] satisfies MenuItem[])
                  : []),
              ],
            },
          ] satisfies MenuEntry[])
        : []),
    ],
    // The note's look, so it can be changed without the formatting bar (Settings can hide it).
    [
      {
        label: t("note.color"),
        icon: "color",
        items: PALETTE_NAMES.map((name) => ({
          label: t(`color.${name}`),
          icon: "color",
          checked: note.color === name,
          onSelect: () => void changeNote(note, { color: name }),
        })),
      },
      {
        label: t("note.font"),
        icon: "font",
        items: FONTS.map((font) => ({
          label: font,
          icon: "font",
          checked: note.font_family === font,
          onSelect: () => void changeNote(note, { font_family: font }),
        })),
      },
      {
        label: t("note.fontSize"),
        icon: "size",
        items: FONT_SIZES.map((size) => ({
          label: String(size),
          icon: "font",
          checked: note.font_size === size,
          onSelect: () => void changeNote(note, { font_size: size }),
        })),
      },
      {
        label: t("note.paper"),
        icon: "note",
        items: [null, ...PAPERS].map((paper) => ({
          label: t(`paper.${paper ?? "plain"}`),
          icon: "note",
          checked: note.paper === paper,
          onSelect: () => void changeNote(note, { paper }),
        })),
      },
    ],
    [
      {
        label: t("note.window"),
        icon: "layers",
        items: [
          { label: t("note.onTop"), icon: "layers", shortcut: "Alt+T", onSelect: () => void toggleOnTop() },
          {
            label: isRolled ? t("note.expand") : t("note.rollUp"),
            icon: isRolled ? "down" : "up",
            onSelect: () => void setRolled(!rolled.current),
          },
          ...fits,
          {
            label: isMinimized ? t("note.restore") : t("note.minimize"),
            icon: "minimize",
            shortcut: "Alt+M",
            onSelect: () => void setMinimized(!minimized.current),
          },
          { label: t("note.hideOthers"), icon: "eyeOff", shortcut: "Alt+F3", onSelect: () => void hideOthers(id) },
          { label: t("note.locate"), icon: "locate", onSelect: () => void locateNote(id) },
        ],
      },
      {
        label: t("note.duplicate"),
        icon: "copy",
        shortcut: "Alt+D",
        onSelect: () =>
          void duplicateNote(note).then((copy) => {
            recordNew(copy);

            return openNote(copy);
          }),
      },
      {
        label: t("template.save"),
        icon: "template",
        shortcut: "Alt+Shift+S",
        onSelect: () => void saveAsTemplate(note, note.title || t("note.untitled")),
      },
      { label: t("info.title"), icon: "info", shortcut: "Alt+I", onSelect: () => void showNoteInfo(note, lang) },
      {
        label: t("note.export"),
        icon: "download",
        items: [
          {
            label: t("note.exportMarkdown"),
            icon: "download",
            shortcut: "Alt+Shift+M",
            onSelect: () => exportAs("md"),
          },
          { label: t("note.exportText"), icon: "download", shortcut: "Alt+Shift+T", onSelect: () => exportAs("txt") },
          {
            label: t("note.copyMarkdown"),
            icon: "copy",
            shortcut: "Alt+Shift+C",
            onSelect: () => void copyMarkdown(note),
          },
          { label: t("note.sendEmail"), icon: "upload", onSelect: () => void sendNote(note, "email") },
          { label: t("note.sendWhatsApp"), icon: "upload", onSelect: () => void sendNote(note, "whatsapp") },
          {
            label: t("note.print"),
            icon: "print",
            shortcut: "Alt+P",
            onSelect: () => {
              setMenuOpen(false);

              // After the menu closes, so the page shows the note.
              setTimeout(() => window.print(), 50);
            },
          },
        ],
      },
    ],
    [
      {
        label: t("note.archive"),
        icon: "archive",
        shortcut: "Alt+Shift+A",
        onSelect: () => {
          save.flush();

          void archiveNote(id);
        },
      },
      {
        label: t("note.trash"),
        icon: "trash",
        danger: true,
        shortcut: "Alt+Shift+Delete",
        onSelect: () => {
          save.flush();

          void trashNote(id);
        },
      },
    ],
  ];

  // Re-registered every render so the handler sees the current items; capture phase runs before the editor's keys.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) {
        return;
      }

      const keys = acceleratorFromEvent(e);

      // Every command, submenus included.
      const items = sections.flat().flatMap((entry) => ("items" in entry ? entry.items : [entry]));

      const item = items.find((i) => i.shortcut === keys);

      if (item) {
        e.preventDefault();

        e.stopPropagation();

        item.onSelect();
      }
    };

    window.addEventListener("keydown", onKey, true);

    return () => window.removeEventListener("keydown", onKey, true);
  });

  // A native popup menu, so it can reach past the note window's edges (a small note would clip an HTML one).
  // shortcut: each open makes a new menu whose resources live until the window closes; reuse one if that matters.
  const openMenu = (e: MouseEvent) => {
    e.preventDefault();

    // A choice list (color, font, size, paper) shows a tick on the current one instead of an icon.
    const native = async (item: Command) =>
      item.checked === undefined
        ? IconMenuItem.new({
            text: item.label,
            icon: await menuIcon(item.icon),
            accelerator: item.shortcut,
            action: item.onSelect,
          })
        : CheckMenuItem.new({ text: item.label, checked: item.checked, action: item.onSelect });

    void (async () => {
      const entries: (IconMenuItem | CheckMenuItem | PredefinedMenuItem | Submenu)[] = [];

      for (const section of sections) {
        if (entries.length > 0) {
          entries.push(await PredefinedMenuItem.new({ item: "Separator" }));
        }

        for (const entry of section) {
          entries.push(
            "items" in entry
              ? await Submenu.new({
                  text: entry.label,
                  icon: await menuIcon(entry.icon),
                  items: await Promise.all(entry.items.map(native)),
                })
              : await native(entry),
          );
        }
      }

      await (await Menu.new({ items: entries })).popup();
    })();
  };

  /** The clicked word's part of the text menu: corrections and Ignore, or Stop ignoring. Empty if it's correct. */
  const spellingItems = async (word: Word) => {
    const ignored = useSettings.getState().device.ignoredWords;

    const wordKey = ignoreKey(word.text);

    if (ignored.includes(wordKey)) {
      return [
        await IconMenuItem.new({
          text: t("edit.spellUnignore", { word: word.text }),
          icon: await menuIcon("eye"),
          action: () => void saveDevice({ ignoredWords: ignored.filter((w) => w !== wordKey) }),
        }),
      ];
    }

    // The rest of the menu still opens if Windows' spell checker fails.
    const suggestions = await spellSuggest(word.text).catch(() => null);

    if (!suggestions || !editor) {
      return [];
    }

    return [
      ...(await Promise.all(
        suggestions.map(async (s) =>
          IconMenuItem.new({
            text: s,
            icon: await menuIcon("check"),
            action: () => replaceWord(editor, word, s),
          }),
        ),
      )),
      await IconMenuItem.new({
        text: t("edit.spellIgnore", { word: word.text }),
        icon: await menuIcon("eyeOff"),
        action: () => void saveDevice({ ignoredWords: [...ignored, wordKey] }),
      }),
    ];
  };

  // Right-click in the text: spelling, clipboard, insert date, web search, formatting, and fitting the window.
  // Cut, copy and paste are Windows' own items (they send Ctrl+X/C/V), so formatting survives them.
  const openTextMenu = (e: MouseEvent) => {
    e.preventDefault();

    if (!editor) {
      return;
    }

    const { from, to } = editor.state.selection;

    const selected = editor.state.doc.textBetween(from, to, " ").trim();

    const style = blockStyleAt(editor.state);

    const run = (command: () => unknown) => () => void command();

    const format = async (label: string, accelerator: string | undefined, icon: IconName, command: () => unknown) =>
      IconMenuItem.new({ text: label, accelerator, icon: await menuIcon(icon), action: run(command) });

    const chain = () => editor.chain().focus();

    const at = editor.view.posAtCoords({ left: e.clientX, top: e.clientY });

    // Only when the click is on a table: the cursor can still be in one the click missed.
    const inTable = isInTable(editor.state) && (e.target as HTMLElement).closest("td, th") !== null;

    const word = at && !locked ? wordAt(editor.state.doc, at.pos) : null;

    void (async () => {
      const separator = () => PredefinedMenuItem.new({ item: "Separator" });

      const spelling = word ? await spellingItems(word) : [];

      const search =
        selected &&
        (await IconMenuItem.new({
          icon: await menuIcon("search"),
          text: t("edit.searchWeb", { text: selected.length > 30 ? `${selected.slice(0, 30)}…` : selected }),
          action: () => void searchWeb(selected),
        }));

      const tableMenu = async () => {
        const sums = [
          ...(addTotalRow(editor.state)
            ? [await format(t("table.totalRow"), "Ctrl+Shift+T", "sum", () => insertSum(editor, addTotalRow))]
            : []),
          ...(sumAbove(editor.state) ? [await format(t("fmt.sum"), "Alt+=", "sum", () => insertSum(editor))] : []),
        ];

        const fill = (dir: "down" | "right") =>
          chain()
            .command(({ state, dispatch }) => fillCells(dir)(state, dispatch))
            .run();

        const [before, after] = isRtlTable(editor) ? ["Right", "Left"] : ["Left", "Right"];

        return Submenu.new({
          text: t("table.title"),
          icon: await menuIcon("grid"),
          items: [
            await format(t("table.rowAbove"), "Alt+Shift+Up", "up", () => chain().addRowBefore().run()),
            await format(t("table.rowBelow"), "Alt+Shift+Down", "down", () => chain().addRowAfter().run()),
            await format(t("table.columnBefore"), `Alt+Shift+${before}`, "plus", () => chain().addColumnBefore().run()),
            await format(t("table.columnAfter"), `Alt+Shift+${after}`, "plus", () => chain().addColumnAfter().run()),
            await separator(),
            ...(sums.length ? [...sums, await separator()] : []),
            await format(t("table.fillDown"), "Ctrl+D", "copy", () => fill("down")),
            await format(t("table.fillRight"), "Ctrl+R", "copy", () => fill("right")),
            await separator(),
            await format(t("table.deleteRow"), "Ctrl+Shift+K", "trash", () => chain().deleteRow().run()),
            await format(t("table.deleteColumn"), "Alt+Shift+K", "trash", () => chain().deleteColumn().run()),
            await format(t("table.delete"), "Ctrl+Shift+Delete", "trash", () => chain().deleteTable().run()),
          ],
        });
      };

      const fillItems = hasFields ? [await format(t("fill.open"), "Alt+C", "template", fillIn)] : [];

      const fitItems = await Promise.all(fits.map((f) => format(f.label, f.shortcut, f.icon, f.onSelect)));

      const entries = locked
        ? [
            await PredefinedMenuItem.new({ item: "Copy", text: t("edit.copy") }),
            await format(t("edit.selectAll"), "Ctrl+A", "selectAll", () => chain().selectAll().run()),
            ...fillItems,
            ...(search ? [await separator(), search] : []),
            await separator(),
            ...fitItems,
          ]
        : [
            ...(spelling.length ? [...spelling, await separator()] : []),
            await format(t("fmt.undo"), "Ctrl+Z", "undo", () => chain().undo().run()),
            await format(t("fmt.redo"), "Ctrl+Y", "redo", () => chain().redo().run()),
            await separator(),
            await PredefinedMenuItem.new({ item: "Cut", text: t("edit.cut") }),
            await PredefinedMenuItem.new({ item: "Copy", text: t("edit.copy") }),
            await PredefinedMenuItem.new({ item: "Paste", text: t("edit.paste") }),
            await format(t("edit.pastePlain"), "Ctrl+Shift+V", "paste", async () => pastePlain(editor, await readText())),
            await format(t("edit.selectAll"), "Ctrl+A", "selectAll", () => chain().selectAll().run()),
            ...fillItems,
            await separator(),
            await format(t("image.menu"), undefined, "image", pickImage),
            ...(inTable ? [await tableMenu()] : []),
            await format(t("note.insertDate"), "Alt+Shift+D", "calendar", () => insertDateTime(editor, lang)),
            await Submenu.new({
              text: t("edit.symbol"),
              icon: await menuIcon("smile"),
              items: [
                ...(await Promise.all(
                  SYMBOLS.map((symbol) =>
                    NativeMenuItem.new({ text: symbol, action: () => chain().insertContent(symbol).run() }),
                  ),
                )),
                await separator(),
                await IconMenuItem.new({ text: t("edit.emojiPanel"), icon: await menuIcon("smile"), enabled: false }),
              ],
            }),
            ...(search ? [search] : []),
            await separator(),
            await format(t("fmt.bold"), "Ctrl+B", "bold", () => chain().toggleBold().run()),
            await format(t("fmt.italic"), "Ctrl+I", "italic", () => chain().toggleItalic().run()),
            await format(t("fmt.underline"), "Ctrl+U", "underline", () => chain().toggleUnderline().run()),
            await format(t("fmt.strike"), "Ctrl+Shift+S", "strike", () => chain().toggleStrike().run()),
            await format(t("fmt.highlight"), "Ctrl+Shift+H", "highlight", () => chain().toggleHighlight().run()),
            ...(from < to
              ? [
                  await Submenu.new({
                    text: t("edit.changeCase"),
                    icon: await menuIcon("textCase"),
                    items: await Promise.all(
                      (["upper", "lower", "title"] as const).map(async (c) =>
                        IconMenuItem.new({
                          text: t(`edit.case.${c}`),
                          icon: await menuIcon("textCase"),
                          action: () => changeCase(editor, c),
                        }),
                      ),
                    ),
                  }),
                ]
              : []),
            await Submenu.new({
              text: t("fmt.align"),
              icon: await menuIcon("alignStart"),
              items: await Promise.all(
                ALIGNS.map((a) =>
                  CheckMenuItem.new({
                    text: t(`fmt.align.${a}`),
                    checked: style.textAlign === a,
                    action: () => chain().command(({ tr }) => applyBlockStyle(tr, { textAlign: a })).run(),
                  }),
                ),
              ),
            }),
            await Submenu.new({
              text: t("fmt.lineHeight"),
              icon: await menuIcon("lineHeight"),
              items: await Promise.all(
                LINE_HEIGHTS.map((h) =>
                  CheckMenuItem.new({
                    text: h === DEFAULT_LINE_HEIGHT ? t("fmt.lineHeight.default", { value: h }) : h,
                    checked: style.lineHeight === h,
                    action: () => chain().command(({ tr }) => applyBlockStyle(tr, { lineHeight: h })).run(),
                  }),
                ),
              ),
            }),
            await format(t("fmt.clear"), undefined, "eraser", () => chain().unsetAllMarks().run()),
            await separator(),
            ...fitItems,
          ];

      await (await Menu.new({ items: entries })).popup();
    })();
  };

  const background = colorHex(previewColor ?? note.color, dark, palette);

  const textColor = note.text_color ?? readableTextColor(background);

  // Opacity is a background alpha (ADR 0001), so the text stays readable.
  const alpha = Math.round((fade && !focused ? opacity * 0.5 : opacity) * 100);

  const titleColor = `color-mix(in srgb, ${background} 85%, black)`;

  const iconButton = "flex size-6 shrink-0 items-center justify-center rounded hover:bg-black/15";

  // Window buttons show while the mouse is over the note (or while they're switched on), so a small
  // note keeps room for its title. Their commands are also in the note menu.
  const onHover = hoverButtons ? "hidden group-hover:flex" : "";

  const showFormatBar = formatBar === "always" || (formatBar === "focus" && focused);

  // Start the OS drag only once the mouse moves: dragging on mousedown (data-tauri-drag-region)
  // hands the press to Windows, which then swallows the second click of a double-click.
  const drag = {
    onMouseDown: (e: MouseEvent) => {
      if (e.button === 0 && !(e.target as HTMLElement).closest("button")) {
        dragFrom.current = { x: e.screenX, y: e.screenY };
      }
    },
    onMouseMove: (e: MouseEvent) => {
      const from = dragFrom.current;

      if (from && e.buttons & 1 && Math.hypot(e.screenX - from.x, e.screenY - from.y) > 3) {
        dragFrom.current = null;

        void win.startDragging();
      }
    },
    onMouseUp: () => {
      dragFrom.current = null;
    },
  };

  if (isMinimized) {
    return (
      <div className="h-full" style={{ padding: SHADOW }}>
        <div
          {...drag}
          role="button"
          tabIndex={0}
          title={`${note.title || t("note.untitled")} — ${t("note.restoreHint")}`}
          aria-label={note.title || t("note.untitled")}
          className="size-full cursor-default rounded-full"
          style={{
            backgroundColor: background,
            border: `1px solid color-mix(in srgb, ${textColor} 25%, transparent)`,
            boxShadow: "0 2px 6px rgb(0 0 0 / 30%), 0 0 1px rgb(0 0 0 / 20%)",
          }}
          onDoubleClick={() => void setMinimized(false)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              void setMinimized(false);
            }
          }}
          onContextMenu={openMenu}
        />
      </div>
    );
  }

  return (
    // The transparent margin holds the note's shadow: the window is SHADOW px bigger all round.
    <div className="group h-full print:h-auto print:!p-0" style={{ padding: SHADOW }}>
      <div
        className={`flex h-full flex-col overflow-hidden print:h-auto print:overflow-visible print:border-0 print:shadow-none ${rounded ? "rounded-md" : ""}`}
        style={{
          backgroundColor: `color-mix(in srgb, ${background} ${alpha}%, transparent)`,
          color: textColor,
          // Keeps notes of the same color apart when they sit side by side.
          border: `1px solid color-mix(in srgb, ${textColor} 25%, transparent)`,
          // Lifts the note off the desktop; fainter as the note gets more transparent.
          boxShadow: shadow
            ? `0 2px 6px rgb(0 0 0 / ${Math.round(alpha * 0.3)}%), 0 0 1px rgb(0 0 0 / ${Math.round(alpha * 0.2)}%)`
            : undefined,
        }}
      >
        <div
          className="flex shrink-0 cursor-default items-center gap-0.5 px-1 select-none print:hidden"
          style={{ height: TITLE_H, backgroundColor: `color-mix(in srgb, ${titleColor} ${alpha}%, transparent)` }}
          {...drag}
          onDoubleClick={(e) => {
            if (!(e.target as HTMLElement).closest("button")) {
              void setRolled(!rolled.current);
            }
          }}
          onContextMenu={openMenu}
        >
          <button
            type="button"
            className={iconButton}
            title={t("note.menu")}
            aria-label={t("note.menu")}
            aria-haspopup="menu"
            onClick={openMenu}
          >
            <Icon name="menu" />
          </button>

          {/* Hidden, not removed, so the empty bar still drags the note; a rolled-up note keeps it. */}
          <span
            dir="auto"
            className={`flex-1 truncate px-1 text-sm font-medium ${showTitle || isRolled ? "" : "invisible group-hover:visible"}`}
          >
            {note.title || t("note.untitled")}
          </span>

          <TaskBadge content={note.content} />

          {reminder && !isDue && <Icon name="bell" className="size-3 shrink-0 opacity-70" />}

          {locked && (
            <button
              type="button"
              className={iconButton}
              title={t("note.lockedHint")}
              aria-label={t("note.unlock")}
              onClick={toggleLock}
            >
              <Icon name="lock" />
            </button>
          )}

          {hasFields && (
            <button
              type="button"
              className={iconButton}
              title={t("fill.open")}
              aria-label={t("fill.open")}
              onClick={fillIn}
            >
              <Icon name="template" />
            </button>
          )}

          <button
            type="button"
            className={`${iconButton} ${onTop ? "bg-black/20" : onHover}`}
            title={t("note.onTop")}
            aria-label={t("note.onTop")}
            aria-pressed={onTop}
            onClick={() => void toggleOnTop()}
          >
            <Icon name="pin" />
          </button>

          <button
            type="button"
            className={`${iconButton} ${isRolled ? "" : onHover}`}
            title={isRolled ? t("note.expand") : t("note.rollUp")}
            aria-label={isRolled ? t("note.expand") : t("note.rollUp")}
            onClick={() => void setRolled(!isRolled)}
          >
            <Icon name={isRolled ? "down" : "up"} />
          </button>

          <button
            type="button"
            className={iconButton}
            title={t("note.close")}
            aria-label={t("note.close")}
            onClick={() => void close()}
          >
            <Icon name="close" />
          </button>
        </div>

        {!isRolled && (
          <>
            {isDue && reminder && <ReminderBanner reminder={reminder} />}

            {note.has_conflict === 1 && <ConflictBanner noteId={id} currentText={note.content_text} />}

            {editor && menuOpen && (
              <NoteMenu
                note={note}
                editor={editor}
                opacity={opacity}
                onOpacity={changeOpacity}
                reminder={reminder}
                onBack={() => setMenuOpen(false)}
                onOpenNote={(target) => void openLinked(target)}
                onTrash={() => {
                  save.flush();

                  void trashNote(id);
                }}
                onArchive={() => {
                  save.flush();

                  void archiveNote(id);
                }}
                actions={false}
              />
            )}

            {/* Kept mounted (just hidden) while the menu is open, so menu commands still reach the editor. */}
            {editor && find && !menuOpen && (
              <FindBar
                editor={editor}
                replace={find.replace && !locked}
                focusKey={find.at}
                onClose={() => setFind(null)}
              />
            )}

            <EditorContent
              editor={editor}
              className={`flex-1 overflow-auto px-3 py-2 print:overflow-visible ${menuOpen ? "hidden" : ""}`}
              style={{
                fontFamily: `"${note.font_family}", "Segoe UI", Tahoma, sans-serif`,
                fontSize: note.font_size,
                ...paperStyle(note.paper, textColor),
              }}
              onContextMenu={openTextMenu}
            />

            {editor && showFormatBar && !menuOpen && !locked && (
              <Toolbar editor={editor} note={note} onPreview={setPreviewColor} />
            )}

            {editor && <LinkPicker editor={editor} noteId={id} />}

            {editor && <ImageDialog editor={editor} />}
          </>
        )}
      </div>
    </div>
  );
}
