import { useEffect, useRef, useState, type MouseEvent } from "react";
import { emit, listen } from "@tauri-apps/api/event";
import { getCurrentWindow, LogicalSize, PhysicalSize } from "@tauri-apps/api/window";
import { EditorContent, type JSONContent } from "@tiptap/react";
import { FindBar } from "../../editor/FindBar";
import { Toolbar } from "../../editor/Toolbar";
import { useNoteEditor } from "../../editor/useNoteEditor";
import { archiveNote, openNote, trashNote } from "../../features/desktop/desktop";
import { acceleratorFromEvent } from "../../features/desktop/hotkeys";
import { getWindow, setWindow } from "../../features/desktop/noteWindows";
import { colorHex, readableTextColor } from "../../features/notes/colors";
import { sinkChecked, taskProgress, uncheckAll, type DocNode } from "../../features/notes/checklist";
import { exportNote } from "../../features/notes/markdown";
import { duplicateNote, getNote, type Note } from "../../features/notes/notes";
import { changeNote, recordNew, useUndoKeys } from "../../features/notes/undo";
import { RenameDialog } from "../../features/notes/RenameDialog";
import { TaskBadge } from "../../features/notes/TaskBadge";
import { saveAsTemplate } from "../../features/notes/templates";
import { ReminderBanner } from "../../features/reminders/ReminderEditor";
import { dueAt, getActiveReminder, type Reminder } from "../../features/reminders/reminders";
import { useSettings, useT } from "../../features/settings/settings";
import { ConflictBanner } from "../../features/sync/ConflictBanner";
import { Menu, MenuItem as NativeMenuItem, PredefinedMenuItem } from "@tauri-apps/api/menu";
import type { MenuItem } from "../../lib/ContextMenu";
import { onChange } from "../../lib/events";
import { Icon } from "../../lib/Icon";
import { NoteMenu } from "./NoteMenu";

/** Title bar height in logical px; must match TITLE_H in src-tauri/src/windows.rs. */
const TITLE_H = 32;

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

  const dark = useSettings((s) => s.dark);

  const rounded = useSettings((s) => s.prefs.roundedNotes);

  const [renaming, setRenaming] = useState(false);

  const rolled = useRef(false);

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

  const { editor, save } = useNoteEditor(note);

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

          await setWindow(
            id,
            rolled.current ? { x: pos.x, y: pos.y } : { x: pos.x, y: pos.y, width: size.width, height: size.height },
          );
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

    void getWindow(id).then((row) => {
      if (!row) {
        return;
      }

      setOnTop(row.always_on_top);

      setOpacity(row.opacity);

      // Rust already sized the window rolled up; adopt that state and the saved expanded size.
      if (row.rolled_up && row.width !== null && row.height !== null) {
        expanded.current = new PhysicalSize(row.width, row.height);

        rolled.current = true;

        setIsRolled(true);
      }
    });

    return () => {
      clearTimeout(timer);

      save.flush();

      void unlisten.then((fns) => fns.forEach((f) => f()));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only: win and save are stable for this window
  }, [id]);

  async function setRolled(next: boolean) {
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

      await win.setSize(new LogicalSize(size.toLogical(await win.scaleFactor()).width, TITLE_H));
    } else {
      // Resizable first: setSize is unreliable on a non-resizable window.
      await win.setResizable(true);

      if (expanded.current) {
        await win.setSize(expanded.current);
      }

      await win.setMinSize(new LogicalSize(160, 120));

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

  const items: MenuItem[] = [
    { label: t("find.find"), icon: "search", shortcut: "Ctrl+F", onSelect: () => openFind(false) },
    { label: t("find.findReplace"), icon: "search", shortcut: "Ctrl+H", onSelect: () => openFind(true) },
    {
      label: t("note.rename"),
      icon: "edit",
      shortcut: "F2",
      onSelect: () => {
        void setRolled(false);

        setRenaming(true);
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
      label: t("note.toChecklist"),
      icon: "checklist",
      shortcut: "Alt+Shift+L",
      onSelect: () => editor?.chain().focus().selectAll().toggleTaskList().run(),
    },
    // Rewritten through the editor, so they save (and undo) like typing.
    ...(editor && taskProgress(note.content)
      ? ([
          {
            label: t("note.uncheckAll"),
            icon: "checklist",
            onSelect: () => editor.commands.setContent(uncheckAll(editor.getJSON() as DocNode) as JSONContent),
          },
          {
            label: t("note.sinkChecked"),
            icon: "checklist",
            onSelect: () => editor.commands.setContent(sinkChecked(editor.getJSON() as DocNode) as JSONContent),
          },
        ] satisfies MenuItem[])
      : []),
    {
      label: note.pinned === 1 ? t("note.unpin") : t("note.pin"),
      icon: "pin",
      shortcut: "Alt+Shift+P",
      onSelect: () => void changeNote(note, { pinned: note.pinned === 1 ? 0 : 1 }),
    },
    { label: t("note.onTop"), icon: "layers", shortcut: "Alt+T", onSelect: () => void toggleOnTop() },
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
    { label: t("note.exportMarkdown"), icon: "download", shortcut: "Alt+Shift+M", onSelect: () => exportAs("md") },
    { label: t("note.exportText"), icon: "download", shortcut: "Alt+Shift+T", onSelect: () => exportAs("txt") },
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
  ];

  // Re-registered every render so the handler sees the current items; capture phase runs before the editor's keys.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) {
        return;
      }

      const keys = acceleratorFromEvent(e);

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

    void (async () => {
      const entries: (NativeMenuItem | PredefinedMenuItem)[] = await Promise.all(
        items.map((item) =>
          NativeMenuItem.new({ text: item.label, accelerator: item.shortcut, action: item.onSelect }),
        ),
      );

      // Keep Move to trash apart from the rest.
      entries.splice(entries.length - 1, 0, await PredefinedMenuItem.new({ item: "Separator" }));

      await (await Menu.new({ items: entries })).popup();
    })();
  };

  const background = colorHex(note.color, dark);

  const textColor = note.text_color ?? readableTextColor(background);

  // Opacity is a background alpha (ADR 0001), so the text stays readable.
  const alpha = Math.round((fade && !focused ? opacity * 0.5 : opacity) * 100);

  const titleColor = `color-mix(in srgb, ${background} 85%, black)`;

  const iconButton = "flex size-6 shrink-0 items-center justify-center rounded hover:bg-black/15";

  return (
    <div
      className={`flex h-full flex-col overflow-hidden print:h-auto print:overflow-visible print:border-0 ${rounded ? "rounded-md" : ""}`}
      style={{
        backgroundColor: `color-mix(in srgb, ${background} ${alpha}%, transparent)`,
        color: textColor,
        // Keeps notes of the same color apart when they sit side by side.
        border: `1px solid color-mix(in srgb, ${textColor} 25%, transparent)`,
      }}
    >
      <div
        className="flex shrink-0 cursor-default items-center gap-0.5 px-1 select-none print:hidden"
        style={{ height: TITLE_H, backgroundColor: `color-mix(in srgb, ${titleColor} ${alpha}%, transparent)` }}
        // Start the OS drag only once the mouse moves: dragging on mousedown (data-tauri-drag-region)
        // hands the press to Windows, which then swallows the second click of a double-click.
        onMouseDown={(e) => {
          if (e.button === 0 && !(e.target as HTMLElement).closest("button")) {
            dragFrom.current = { x: e.screenX, y: e.screenY };
          }
        }}
        onMouseMove={(e) => {
          const from = dragFrom.current;

          if (from && e.buttons & 1 && Math.hypot(e.screenX - from.x, e.screenY - from.y) > 3) {
            dragFrom.current = null;

            void win.startDragging();
          }
        }}
        onMouseUp={() => {
          dragFrom.current = null;
        }}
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

        <span dir="auto" className="flex-1 truncate px-1 text-sm font-medium">
          {note.title || t("note.untitled")}
        </span>

        <TaskBadge content={note.content} />

        {reminder && !isDue && <Icon name="bell" className="size-3 shrink-0 opacity-70" />}

        <button
          type="button"
          className={`${iconButton} ${onTop ? "bg-black/20" : ""}`}
          title={t("note.onTop")}
          aria-label={t("note.onTop")}
          aria-pressed={onTop}
          onClick={() => void toggleOnTop()}
        >
          <Icon name="pin" />
        </button>

        <button
          type="button"
          className={iconButton}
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

          {note.has_conflict === 1 && <ConflictBanner noteId={id} />}

          {editor && menuOpen && (
            <NoteMenu
              note={note}
              editor={editor}
              opacity={opacity}
              onOpacity={changeOpacity}
              reminder={reminder}
              onBack={() => setMenuOpen(false)}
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
            <FindBar editor={editor} replace={find.replace} focusKey={find.at} onClose={() => setFind(null)} />
          )}

          <EditorContent
            editor={editor}
            className={`flex-1 overflow-auto px-3 py-2 print:overflow-visible ${menuOpen ? "hidden" : ""}`}
            style={{ fontFamily: `"${note.font_family}", "Segoe UI", Tahoma, sans-serif`, fontSize: note.font_size }}
          />

          {editor && focused && !menuOpen && <Toolbar editor={editor} note={note} />}
        </>
      )}

      {renaming && <RenameDialog note={note} onClose={() => setRenaming(false)} />}
    </div>
  );
}
