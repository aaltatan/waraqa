import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import {
  currentMonitor,
  getAllWindows,
  getCurrentWindow,
  LogicalSize,
  PhysicalPosition,
  PhysicalSize,
} from "@tauri-apps/api/window";
import { EditorContent } from "@tiptap/react";
import { Toolbar } from "../../editor/Toolbar";
import { useNoteEditor } from "../../editor/useNoteEditor";
import { archiveNote, openNote, trashNote } from "../../features/desktop/desktop";
import { getWindow, setWindow } from "../../features/desktop/noteWindows";
import { snap } from "../../features/desktop/snap";
import { colorHex, readableTextColor } from "../../features/notes/colors";
import { getNote, type Note } from "../../features/notes/notes";
import { ReminderBanner } from "../../features/reminders/ReminderEditor";
import { dueAt, getActiveReminder, type Reminder } from "../../features/reminders/reminders";
import { useSettings, useT } from "../../features/settings/settings";
import { ConflictBanner } from "../../features/sync/ConflictBanner";
import { onChange } from "../../lib/events";
import { Icon } from "../../lib/Icon";
import { NoteMenu } from "./NoteMenu";

/** Title bar height in logical px; must match TITLE_H in src-tauri/src/windows.rs. */
const TITLE_H = 32;

/** How close (logical px) a note has to be dropped to an edge to snap to it. */
const SNAP_GAP = 12;

/** Moves the window onto a nearby screen edge or another open note's edge. */
async function snapWindow() {
  const win = getCurrentWindow();

  const monitor = await currentMonitor();

  if (!monitor) {
    return;
  }

  const rect = async (w: typeof win) => ({ ...(await w.outerPosition()), ...(await w.outerSize()) });

  const others = [];

  for (const w of await getAllWindows()) {
    if (w.label !== win.label && w.label.startsWith("note-") && (await w.isVisible())) {
      others.push(await rect(w));
    }
  }

  const r = await rect(win);

  const area = { ...monitor.workArea.position, ...monitor.workArea.size };

  const to = snap(r, area, others, SNAP_GAP * monitor.scaleFactor);

  if (to.x !== r.x || to.y !== r.y) {
    await win.setPosition(new PhysicalPosition(to.x, to.y));
  }
}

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
      if (c.type === "note" && (c.id === undefined || c.id === id)) {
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

  const rolled = useRef(false);

  const expanded = useRef<PhysicalSize | null>(null);

  const dragFrom = useRef<{ x: number; y: number } | null>(null);

  const [isRolled, setIsRolled] = useState(false);

  const [onTop, setOnTop] = useState(false);

  const [opacity, setOpacity] = useState(1);

  const [focused, setFocused] = useState(document.hasFocus());

  const [menuOpen, setMenuOpen] = useState(false);

  const [reminder, setReminder] = useState<Reminder | null>(null);

  // Set on load; the Rust scheduler's `reminder:due` event triggers the reload at the due time.
  const [isDue, setIsDue] = useState(false);

  const { editor, save } = useNoteEditor(note);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    let moved = false;

    // Debounced geometry save; size is skipped while rolled so the row keeps the expanded size.
    // shortcut: snapping runs once the window has been still for 300 ms (not live while dragging);
    // hooking WM_MOVING in Rust would snap during the drag if that feels better.
    const saveGeometry = (move: boolean) => {
      moved ||= move;

      clearTimeout(timer);

      timer = setTimeout(() => {
        void (async () => {
          if (moved) {
            moved = false;

            await snapWindow();
          }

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
      win.onMoved(() => saveGeometry(true)),
      win.onResized(() => saveGeometry(false)),
      win.onFocusChanged(({ payload }) => {
        setFocused(payload);

        if (!payload) {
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

  const background = colorHex(note.color, dark);

  const textColor = note.text_color ?? readableTextColor(background);

  // Opacity is a background alpha (ADR 0001), so the text stays readable.
  const alpha = Math.round((fade && !focused ? opacity * 0.5 : opacity) * 100);

  const titleColor = `color-mix(in srgb, ${background} 85%, black)`;

  const iconButton = "flex size-6 shrink-0 items-center justify-center rounded hover:bg-black/15";

  return (
    <div
      className="flex h-full flex-col overflow-hidden rounded-md print:h-auto print:overflow-visible"
      style={{ backgroundColor: `color-mix(in srgb, ${background} ${alpha}%, transparent)`, color: textColor }}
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
      >
        <button
          type="button"
          className={iconButton}
          title={t("note.menu")}
          aria-label={t("note.menu")}
          aria-expanded={menuOpen}
          onClick={() => {
            if (rolled.current) {
              void setRolled(false);
            }

            setMenuOpen((open) => !open);
          }}
        >
          <Icon name="menu" />
        </button>

        <span dir="auto" className="flex-1 truncate px-1 text-sm font-medium">
          {note.title || t("note.untitled")}
        </span>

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
              onDuplicated={(copy) => void openNote(copy)}
            />
          )}

          {/* Kept mounted (just hidden) while the menu is open, so menu commands still reach the editor. */}
          <EditorContent
            editor={editor}
            className={`flex-1 overflow-auto px-3 py-2 print:overflow-visible ${menuOpen ? "hidden" : ""}`}
            style={{ fontFamily: `"${note.font_family}", "Segoe UI", Tahoma, sans-serif`, fontSize: note.font_size }}
          />

          {editor && focused && !menuOpen && <Toolbar editor={editor} />}
        </>
      )}
    </div>
  );
}
