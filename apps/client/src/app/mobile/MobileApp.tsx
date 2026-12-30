import { useEffect, useRef, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { EditorContent } from "@tiptap/react";
import { isPermissionGranted, requestPermission } from "@tauri-apps/plugin-notification";
import { z } from "zod";
import { Toolbar } from "../../editor/Toolbar";
import { useNoteEditor } from "../../editor/useNoteEditor";
import { createGroup, type Group } from "../../features/groups/groups";
import { colorHex, paperStyle, readableTextColor } from "../../features/notes/colors";
import {
  createNote,
  fromImage,
  fromText,
  deleteNoteForever,
  emptyTrash,
  getNote,
  previewLines,
  updateNote,
  type Note,
} from "../../features/notes/notes";
import { TaskBadge } from "../../features/notes/TaskBadge";
import { useNotes } from "../../features/notes/useNotes";
import { TemplatePicker } from "../../features/notes/TemplatePicker";
import { useBulkMenu, useCardMenu, type CardActions } from "../../features/notes/useCardMenu";
import { ImageDialog, ImageForm } from "../../features/notes/ImageDialog";
import { LinkPicker } from "../../features/notes/LinkPicker";
import { changeNote, recordNew } from "../../features/notes/undo";
import { UndoToast } from "../../features/notes/UndoToast";
import { fromTemplate } from "../../features/notes/templates";
import { ReminderBanner } from "../../features/reminders/ReminderEditor";
import { dueAt, getActiveReminder, listPending, type Reminder } from "../../features/reminders/reminders";
import { RemindersList } from "../../features/reminders/RemindersList";
import { isFiltered } from "../../features/search/filter";
import { FilterBar } from "../../features/search/FilterBar";
import { closePalette, openPalette, Palette, usePalette } from "../../features/search/Palette";
import { useNoteList } from "../../features/search/useNoteList";
import { SettingsView } from "../../features/settings/SettingsView";
import { saveDevice, useSettings, useT, type Template } from "../../features/settings/settings";
import { ConflictBanner } from "../../features/sync/ConflictBanner";
import { SyncStatusLine } from "../../features/sync/SyncSection";
import { syncNow, useSyncStatus } from "../../features/sync/sync";
import { TagChips } from "../../features/tags/TagEditor";
import type { Tag } from "../../features/tags/tags";
import { ConfirmButton } from "../../lib/ConfirmButton";
import { onChange } from "../../lib/events";
import { Empty } from "../../lib/Empty";
import { Icon, type IconName } from "../../lib/Icon";
import { textToFill } from "../../features/notes/fill";
import { FillDialog } from "../../features/notes/FillForm";
import { RenameDialog } from "../../features/notes/RenameDialog";
import { NoteMenu } from "../note/NoteMenu";

/** undefined = all notes, null = notes without a group. */
type Screen =
  | { kind: "notes"; group?: string | null }
  | { kind: "reminders" }
  | { kind: "archive" }
  | { kind: "trash" }
  | { kind: "settings" };

/** What a card's menu does on a phone (there are no note windows to close). */
const cardActions = (open: (id: string) => void): CardActions => ({
  open,
  archive: (id) => updateNote(id, { archived_at: Date.now() }),
  trash: (id) => updateNote(id, { trashed_at: Date.now() }),
});

const iconButton = "flex size-12 shrink-0 items-center justify-center rounded-full active:bg-black/10";

/**
 * Android's back button walks back through the browser history. While anything is open (a note, the
 * drawer, trash or settings) one extra history entry is kept, so back closes the top thing instead of
 * leaving the app.
 */
function useBackButton(depth: number, closeTop: () => void) {
  const guarded = useRef(false);

  const skipNext = useRef(false);

  const latest = useRef({ depth, closeTop });

  useEffect(() => {
    latest.current = { depth, closeTop };

    if (depth > 0 && !guarded.current) {
      history.pushState(null, "");

      guarded.current = true;
    }

    // Everything was closed on screen: drop the guard so the next back press leaves the app.
    if (depth === 0 && guarded.current) {
      skipNext.current = true;

      guarded.current = false;

      history.back();
    }
  }, [depth, closeTop]);

  useEffect(() => {
    const onPop = () => {
      if (skipNext.current) {
        skipNext.current = false;

        return;
      }

      // A dialog (Fill in and copy, Rename) closes on its own first, leaving the note open.
      const dialog = document.querySelector<HTMLDialogElement>("dialog[open]");

      if (dialog) {
        dialog.close();

        history.pushState(null, "");

        return;
      }

      guarded.current = false;

      const { depth: open, closeTop: close } = latest.current;

      if (open === 0) {
        return;
      }

      close();

      if (open > 1) {
        history.pushState(null, "");

        guarded.current = true;
      }
    };

    window.addEventListener("popstate", onPop);

    return () => window.removeEventListener("popstate", onPop);
  }, []);
}

/** How far (px) the list must be pulled down past its top to start a sync. */
const PULL_TRIGGER = 70;

/**
 * A scrolling area that syncs when pulled down from its top, with a spinner while pulling and while
 * that sync runs. Pulling does nothing while sync is off (signed out).
 */
function PullToSync({ className, children }: { className: string; children: ReactNode }) {
  const t = useT();

  const start = useRef<number | null>(null);

  const [distance, setDistance] = useState(0);

  const [waiting, setWaiting] = useState(false);

  function sync() {
    setWaiting(true);

    // Spin until the round this starts is over (or until the current one is, if one is running).
    let started = useSyncStatus.getState().state === "syncing";

    const unsubscribe = useSyncStatus.subscribe(({ state }) => {
      if (state === "syncing") {
        started = true;
      } else if (started) {
        unsubscribe();

        setWaiting(false);
      }
    });

    syncNow();
  }

  const shown = waiting ? PULL_TRIGGER : distance;

  return (
    <main
      className={className}
      onTouchStart={(e) => {
        const off = useSyncStatus.getState().state === "off";

        start.current = !off && !waiting && e.currentTarget.scrollTop === 0 ? e.touches[0].clientY : null;
      }}
      onTouchMove={(e) => {
        if (start.current !== null) {
          // Damped, so the spinner trails the finger like a rubber band.
          setDistance(Math.max(0, Math.min((e.touches[0].clientY - start.current) / 2, PULL_TRIGGER * 1.4)));
        }
      }}
      onTouchEnd={() => {
        if (distance >= PULL_TRIGGER) {
          sync();
        }

        start.current = null;

        setDistance(0);
      }}
    >
      {shown > 0 && (
        <div
          role="status"
          aria-label={t("sync.syncing")}
          style={{ height: shown }}
          className="flex items-center justify-center overflow-hidden text-gray-500"
        >
          <span
            className={`flex size-9 items-center justify-center rounded-full bg-white shadow ring-1 ring-black/10 ${waiting ? "animate-spin" : ""}`}
            style={
              waiting
                ? undefined
                : { rotate: `${(distance / PULL_TRIGGER) * 270}deg`, opacity: distance / PULL_TRIGGER }
            }
          >
            <Icon name="sync" className="size-5" />
          </span>
        </div>
      )}

      {children}
    </main>
  );
}

export default function MobileApp() {
  const t = useT();

  const { notes, groups, loaded: notesLoaded } = useNotes();

  const [screen, setScreen] = useState<Screen>({ kind: "notes" });

  const [drawer, setDrawer] = useState(false);

  const [editing, setEditing] = useState<string | null>(null);

  /** A picture shared from another app, waiting for its size and quality; its note is made on Insert. */
  const [shared, setShared] = useState<{ file: File; text: string } | null>(null);

  const inserting = useRef(false);

  // Links from outside: Share → Waraqa (text or a picture for a new note), the home-screen widget (open a note,
  // or + for a new one in the group open here), the app icon's commands (new note, find, reminders)
  // and tapped notifications (open their note). Taken on start too: a link that launched the app
  // arrived before this page was listening.
  useEffect(() => {
    const take = async () => {
      // A link that started the app comes before the settings (default color, open group) load.
      await new Promise<void>((resolve) => {
        if (useSettings.getState().loaded) {
          resolve();

          return;
        }

        const stop = useSettings.subscribe((s) => {
          if (s.loaded) {
            stop();

            resolve();
          }
        });
      });

      const { prefs, device } = useSettings.getState();

      for (const request of Incoming.array().parse(await invoke("take_incoming"))) {
        // Whatever is open here gives way to what the link asks for.
        closePalette();

        setDrawer(false);

        setShared(null);

        if (request.kind === "image") {
          setEditing(null);

          // An unreadable picture becomes an empty file, so the window says it can't be opened.
          const bytes = await invoke("read_shared_image", { uri: request.uri })
            .then((reply) => z.instanceof(ArrayBuffer).parse(reply))
            .catch(() => new ArrayBuffer(0));

          setShared({ file: new File([bytes], ""), text: request.text });

          continue;
        }

        if (request.kind === "find" || request.kind === "reminders") {
          setEditing(null);

          if (request.kind === "find") {
            openPalette();
          } else {
            setScreen({ kind: "reminders" });
          }

          continue;
        }

        if (request.kind === "open") {
          setEditing(request.id);

          continue;
        }

        const id = await createNote({
          color: prefs.noteColor,
          font_family: prefs.noteFontFamily,
          font_size: prefs.noteFontSize,
          group_id: request.kind === "new" ? device.visibleGroup : null,
          ...(request.kind === "text" && fromText(request.text)),
        });

        setEditing(id);
      }
    };

    void take();

    const unlisten = listen("share:incoming", () => void take());

    return () => void unlisten.then((f) => f());
  }, []);

  const loaded = useSettings((s) => s.loaded);

  // The home-screen widget shows the group open here (NotesWidget.kt), so remember it as
  // visibleGroup, and open it again when the app starts. Ungrouped counts as all notes.
  useEffect(
    () =>
      useSettings.subscribe((s, prev) => {
        if (s.loaded && !prev.loaded && s.device.visibleGroup !== null) {
          setScreen({ kind: "notes", group: s.device.visibleGroup });
        }
      }),
    [],
  );

  useEffect(() => {
    if (!loaded || screen.kind !== "notes") {
      return;
    }

    const group = typeof screen.group === "string" ? screen.group : null;

    if (group !== useSettings.getState().device.visibleGroup) {
      void saveDevice({ visibleGroup: group });
    }
  }, [loaded, screen]);

  const atHome = screen.kind === "notes" && screen.group === undefined;

  const finding = usePalette((s) => s.open);

  // Selected cards (touch and hold starts selecting). Only those on the current screen count.
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

  const list = useNoteList();

  const reorder = useSettings((s) => s.device.sortBy) === "manual" && !isFiltered(list.filters);

  /** Follows a link to another note. Reads it fresh: the editor keeps the first version of this function. */
  const openLinked = async (id: string) => {
    const linked = await getNote(id);

    if (linked && linked.trashed_at === null) {
      setEditing(id);
    } else {
      window.alert(t("link.gone"));
    }
  };

  const active = notes.filter((n) => n.trashed_at === null && n.archived_at === null);

  const archived = notes.filter((n) => n.trashed_at === null && n.archived_at !== null);

  const trashed = notes.filter((n) => n.trashed_at !== null);

  const shown =
    screen.kind === "notes" && screen.group !== undefined ? active.filter((n) => n.group_id === screen.group) : active;

  const visible =
    screen.kind === "trash"
      ? trashed
      : screen.kind === "archive"
        ? list.apply(archived)
        : screen.kind === "notes"
          ? list.apply(shown)
          : [];

  const picked = visible.filter((n) => selected.has(n.id));

  const selecting = picked.length > 0;

  const mode = screen.kind === "trash" || screen.kind === "archive" ? screen.kind : "notes";

  const bulk = useBulkMenu(mode, groups, () => setSelected(new Set()));

  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);

      if (!next.delete(id)) {
        next.add(id);
      }

      return next;
    });

  const depth =
    Number(finding) +
    Number(editing !== null) +
    Number(drawer) +
    Number(!atHome) +
    Number(selecting) +
    Number(shared !== null);

  useBackButton(depth, () => {
    if (finding) {
      closePalette();
    } else if (selecting) {
      setSelected(new Set());
    } else if (editing !== null) {
      setEditing(null);
    } else if (drawer) {
      setDrawer(false);
    } else {
      setScreen({ kind: "notes" });
    }
  });

  // Archived notes open too, so they can be read and taken out of the archive.
  const editingNote = notes.find((n) => n.id === editing && n.trashed_at === null);

  const empty = (text: string, icon: IconName) =>
    isFiltered(list.filters) ? <Empty icon="search" text={t("search.none")} /> : <Empty icon={icon} text={text} />;

  const cards = {
    tags: list.tags,
    noteTags: list.noteTags,
    onOpen: setEditing,
    loaded: notesLoaded,
    selected: selecting ? selected : undefined,
    onSelect: toggle,
  };

  if (editingNote) {
    return (
      <>
        <MobileEditor
          key={editingNote.id}
          note={editingNote}
          onClose={() => setEditing(null)}
          onOpenNote={(id) => void openLinked(id)}
        />

        <NotificationPrompt />
      </>
    );
  }

  const title =
    screen.kind === "trash"
      ? t("manager.trash")
      : screen.kind === "archive"
        ? t("manager.archive")
        : screen.kind === "settings"
          ? t("manager.settings")
          : screen.kind === "reminders"
            ? t("reminders.title")
            : screen.group === undefined
              ? t("manager.allNotes")
              : screen.group === null
                ? t("manager.ungrouped")
                : (groups.find((g) => g.id === screen.group)?.name ?? "");

  async function addNote(template?: Template) {
    const { prefs } = useSettings.getState();

    const id = await createNote({
      color: prefs.noteColor,
      font_family: prefs.noteFontFamily,
      font_size: prefs.noteFontSize,
      group_id: screen.kind === "notes" ? (screen.group ?? null) : null,
      ...(template && fromTemplate(template)),
    });

    recordNew(id);

    setEditing(id);
  }

  async function insertShared(src: string, text: string) {
    const { prefs } = useSettings.getState();

    inserting.current = true;

    try {
      const id = await createNote({
        color: prefs.noteColor,
        font_family: prefs.noteFontFamily,
        font_size: prefs.noteFontSize,
        group_id: null,
        ...fromImage(src, text),
      });

      setEditing(id);
    } finally {
      inserting.current = false;

      setShared(null);
    }
  }

  return (
    <div className="flex h-full flex-col bg-gray-50 font-sans text-gray-900">
      {selecting && (
        <header className="flex shrink-0 items-center gap-1 border-b border-gray-200 bg-gray-200 px-2 py-1">
          <button
            type="button"
            className={iconButton}
            aria-label={t("select.clear")}
            onClick={() => setSelected(new Set())}
          >
            <Icon name="close" className="size-5" />
          </button>

          <h1 className="flex-1 truncate text-lg font-semibold">{t("select.count", { count: picked.length })}</h1>

          {picked.length < visible.length && (
            <button
              type="button"
              className="rounded px-3 py-2 text-sm active:bg-black/10"
              onClick={() => setSelected(new Set(visible.map((n) => n.id)))}
            >
              {t("select.all")}
            </button>
          )}

          <button
            type="button"
            className={iconButton}
            aria-label={t("select.actions")}
            onClick={(e) => bulk.open(e, picked)}
          >
            <Icon name="more" className="size-5" />
          </button>
        </header>
      )}

      <header
        className={`flex shrink-0 items-center gap-1 border-b border-gray-200 px-2 py-1 ${selecting ? "hidden" : ""}`}
      >
        <button
          type="button"
          className={iconButton}
          aria-label={t("mobile.menu")}
          aria-expanded={drawer}
          onClick={() => setDrawer(true)}
        >
          <Icon name="menu" className="size-5" />
        </button>

        <h1 dir="auto" className="flex-1 truncate text-lg font-semibold">
          {title}
        </h1>

        <button type="button" className={iconButton} aria-label={t("palette.title")} onClick={openPalette}>
          <Icon name="search" className="size-5" />
        </button>

        {screen.kind === "notes" && (
          <TemplatePicker
            className="max-w-36 rounded border border-gray-300 bg-white px-2 py-1.5 text-sm"
            onPick={(template) => void addNote(template)}
          />
        )}

        {screen.kind === "trash" && trashed.length > 0 && (
          <ConfirmButton
            className="inline-flex items-center gap-1.5 rounded px-3 py-2 text-sm text-red-700 active:bg-gray-200"
            title={t("confirm.emptyTrash.title")}
            message={t("confirm.emptyTrash.message", { count: trashed.length })}
            action={t("manager.emptyTrash")}
            onConfirm={() => void emptyTrash()}
          >
            <Icon name="trash" className="size-4" />

            {t("manager.emptyTrash")}
          </ConfirmButton>
        )}
      </header>

      <PullToSync className="min-h-0 flex-1 overflow-auto p-3">
        {screen.kind === "settings" && <SettingsView />}

        {(screen.kind === "notes" || screen.kind === "archive") && (
          <FilterBar filters={list.filters} onChange={list.setFilters} tags={list.tags} className="mb-3 text-base" />
        )}

        {screen.kind === "reminders" && <RemindersList notes={notes} actions={cardActions(setEditing)} />}

        {screen.kind === "trash" && (
          <Cards
            notes={trashed}
            empty={<Empty icon="trash" text={t("manager.trashEmpty")} />}
            {...cards}
            mode="trash"
          />
        )}

        {screen.kind === "archive" && (
          <Cards
            notes={list.apply(archived)}
            empty={empty(t("manager.archiveEmpty"), "archive")}
            {...cards}
            mode="archive"
          />
        )}

        {screen.kind === "notes" && (
          <Cards notes={list.apply(shown)} empty={empty(t("manager.empty"), "note")} {...cards} reorder={reorder} />
        )}
      </PullToSync>

      {screen.kind === "notes" && !selecting && (
        <button
          type="button"
          aria-label={t("manager.newNote")}
          onClick={() => void addNote()}
          style={{ bottom: "calc(1.25rem + env(safe-area-inset-bottom))" }}
          className="fixed end-5 flex size-14 items-center justify-center rounded-full bg-accent text-on-accent shadow-lg active:bg-accent/85"
        >
          <Icon name="plus" className="size-6" />
        </button>
      )}

      {drawer && (
        <Drawer
          groups={groups}
          notes={active}
          trashCount={trashed.length}
          archiveCount={archived.length}
          screen={screen}
          onPick={(next) => {
            setScreen(next);

            setDrawer(false);
          }}
          onClose={() => setDrawer(false)}
        />
      )}

      <NotificationPrompt />

      <Palette notes={notes} onOpen={setEditing} />

      <UndoToast />

      {shared && (
        <ImageForm
          key={shared.file.lastModified}
          file={shared.file}
          used={0}
          onInsert={(src) => void insertShared(src, shared.text)}
          // On Insert it goes once its note opens: with nothing open in between, the back button's
          // history entry (useBackButton) would be dropped and added again at the same time.
          onClose={() => !inserting.current && setShared(null)}
        />
      )}

      {bulk.element}
    </div>
  );
}

/** A request from a link into the app (src-tauri/src/share.rs). */
const Incoming = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("text"), text: z.string() }),
  z.object({ kind: z.literal("image"), uri: z.string(), text: z.string() }),
  z.object({ kind: z.literal("new") }),
  z.object({ kind: z.literal("find") }),
  z.object({ kind: z.literal("reminders") }),
  z.object({ kind: z.literal("open"), id: z.string() }),
]);

/** Answered (or put off) once per app start, so it doesn't come back on every change. */
let promptDone = false;

/** Explains why the app wants notifications, once a reminder or sync needs them. */
function NotificationPrompt() {
  const t = useT();

  const [state, setState] = useState<"hidden" | "ask" | "denied">("hidden");

  // Signed in and wanting to hear about other devices' changes: asked once, not on every start.
  const forSync = useSettings(({ device }) => device.account !== null && device.notifyRemote && !device.notifyAsked);

  useEffect(() => {
    const check = async () => {
      if (promptDone || (!forSync && (await listPending()).length === 0) || (await isPermissionGranted())) {
        return;
      }

      setState("ask");
    };

    void check();

    const off = onChange((c) => c.type === "reminder" && void check());

    return () => void off.then((unlisten) => unlisten());
  }, [forSync]);

  if (state === "hidden") {
    return null;
  }

  const close = () => {
    promptDone = true;

    setState("hidden");

    void saveDevice({ notifyAsked: true });
  };

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/40 p-6">
      <div
        role="dialog"
        aria-labelledby="notify-title"
        className="max-w-sm space-y-3 rounded-xl bg-white p-5 text-gray-900 shadow-xl"
      >
        <Icon name="bell" className="size-8" />

        <h2 id="notify-title" className="text-lg font-semibold">
          {t("notify.title")}
        </h2>

        <p>{state === "ask" ? t("notify.body") : t("notify.denied")}</p>

        <div className="flex justify-end gap-2">
          {state === "ask" ? (
            <>
              <button type="button" className="rounded px-3 py-2 active:bg-gray-200" onClick={close}>
                {t("notify.later")}
              </button>

              <button
                type="button"
                className="rounded bg-accent px-3 py-2 text-on-accent active:bg-accent/85"
                onClick={() =>
                  void requestPermission().then((answer) => {
                    if (answer === "granted") {
                      close();
                    } else {
                      setState("denied");
                    }
                  })
                }
              >
                {t("notify.allow")}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="rounded bg-accent px-3 py-2 text-on-accent active:bg-accent/85"
              onClick={close}
            >
              {t("notify.close")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Drawer(props: {
  groups: Group[];
  notes: Note[];
  trashCount: number;
  archiveCount: number;
  screen: Screen;
  onPick: (screen: Screen) => void;
  onClose: () => void;
}) {
  const t = useT();

  const dark = useSettings((s) => s.dark);

  const palette = useSettings((s) => s.prefs.palette);

  const [newGroup, setNewGroup] = useState<string | null>(null);

  const { screen } = props;

  const item = (selected: boolean) =>
    `flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-start active:bg-gray-200 ${selected ? "bg-gray-200 font-semibold" : ""}`;

  const isGroup = (group: string | null | undefined) => screen.kind === "notes" && screen.group === group;

  return (
    <div className="fixed inset-0 z-10 flex">
      <nav
        className="drawer-panel flex w-72 max-w-[85%] flex-col gap-0.5 overflow-auto bg-white p-3 shadow-xl"
        style={{
          paddingTop: "calc(0.75rem + env(safe-area-inset-top))",
          paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))",
        }}
      >
        <button type="button" className={item(isGroup(undefined))} onClick={() => props.onPick({ kind: "notes" })}>
          <Icon name="note" className="size-4" />

          <span className="flex-1">{t("manager.allNotes")}</span>

          <span className="text-gray-500">{props.notes.length}</span>
        </button>

        <button
          type="button"
          className={item(isGroup(null))}
          onClick={() => props.onPick({ kind: "notes", group: null })}
        >
          <Icon name="inbox" className="size-4" />

          <span className="flex-1">{t("manager.ungrouped")}</span>

          <span className="text-gray-500">{props.notes.filter((n) => n.group_id === null).length}</span>
        </button>

        <h2 className="mt-4 mb-1 px-3 text-xs font-semibold text-gray-500">{t("manager.groups")}</h2>

        {props.groups.map((g) => (
          <button
            key={g.id}
            type="button"
            className={item(isGroup(g.id))}
            onClick={() => props.onPick({ kind: "notes", group: g.id })}
          >
            <span style={{ color: colorHex(g.color, dark, palette) }}>
              <Icon name="folder" className="size-4" />
            </span>

            <span dir="auto" className="flex-1 truncate">
              {g.name}
            </span>

            <span className="text-gray-500">{props.notes.filter((n) => n.group_id === g.id).length}</span>
          </button>
        ))}

        {newGroup === null ? (
          <button type="button" className={`${item(false)} text-gray-600`} onClick={() => setNewGroup("")}>
            <Icon name="plus" className="size-4" />

            {t("manager.newGroup")}
          </button>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();

              if (newGroup.trim()) {
                void createGroup(newGroup.trim()).then((id) => props.onPick({ kind: "notes", group: id }));
              }

              setNewGroup(null);
            }}
          >
            <input
              autoFocus
              dir="auto"
              enterKeyHint="done"
              value={newGroup}
              placeholder={t("manager.groupName")}
              onChange={(e) => setNewGroup(e.target.value)}
              onBlur={() => setNewGroup(null)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2"
            />
          </form>
        )}

        <div className="mt-auto space-y-0.5 pt-4">
          <button
            type="button"
            className={item(screen.kind === "reminders")}
            onClick={() => props.onPick({ kind: "reminders" })}
          >
            <Icon name="bell" className="size-4" />

            <span className="flex-1">{t("reminders.title")}</span>
          </button>

          <button
            type="button"
            className={item(screen.kind === "archive")}
            onClick={() => props.onPick({ kind: "archive" })}
          >
            <Icon name="archive" className="size-4" />

            <span className="flex-1">{t("manager.archive")}</span>

            <span className="text-gray-500">{props.archiveCount}</span>
          </button>

          <button
            type="button"
            className={item(screen.kind === "trash")}
            onClick={() => props.onPick({ kind: "trash" })}
          >
            <Icon name="trash" className="size-4" />

            <span className="flex-1">{t("manager.trash")}</span>

            <span className="text-gray-500">{props.trashCount}</span>
          </button>

          <button
            type="button"
            className={item(screen.kind === "settings")}
            onClick={() => props.onPick({ kind: "settings" })}
          >
            <Icon name="settings" className="size-4" />

            {t("manager.settings")}
          </button>

          <SyncStatusLine className="px-3 pt-2" />
        </div>
      </nav>

      <button
        type="button"
        aria-label={t("mobile.back")}
        className="drawer-scrim flex-1 bg-black/30"
        onClick={props.onClose}
      />
    </div>
  );
}

/**
 * Masonry of colored cards: tap opens the note; in the trash, restore or delete instead. ⋮ opens the
 * same card menu as a right-click in the desktop Notes Manager. Touch and hold selects a card; while
 * any is selected (`selected` set), a tap selects or unselects instead.
 */
function Cards({
  notes,
  empty,
  tags,
  noteTags,
  loaded,
  mode = "notes",
  selected,
  reorder = false,
  onOpen,
  onSelect,
}: {
  notes: Note[];
  empty: ReactNode;
  tags: Tag[];
  noteTags: Map<string, string[]>;
  loaded: boolean;
  mode?: "notes" | "archive" | "trash";
  selected?: ReadonlySet<string>;
  /** Manual sort: the card menu gets Move up and Move down. */
  reorder?: boolean;
  onOpen: (id: string) => void;
  onSelect: (id: string) => void;
}) {
  const dark = useSettings((s) => s.dark);

  const palette = useSettings((s) => s.prefs.palette);

  const t = useT();

  const trash = mode === "trash";

  const menu = useCardMenu(mode, cardActions(onOpen), reorder ? notes : []);

  if (notes.length === 0) {
    return loaded ? empty : null;
  }

  return (
    <>
      <ul className="columns-2 gap-3 pb-20 sm:columns-3 lg:columns-4">
        {notes.map((note) => {
          const background = colorHex(note.color, dark, palette);

          const isSelected = selected?.has(note.id) === true;

          return (
            <li
              key={note.id}
              // Android's WebView turns a touch and hold into a contextmenu event.
              onContextMenu={(e) => {
                e.preventDefault();

                if (!isSelected) {
                  onSelect(note.id);
                }
              }}
              className={`relative mb-3 break-inside-avoid overflow-hidden rounded-xl shadow-sm select-none ${isSelected ? "ring-3 ring-accent" : "ring-1 ring-black/10"}`}
              style={{
                backgroundColor: background,
                color: note.text_color ?? readableTextColor(background),
                ...paperStyle(note.paper, note.text_color ?? readableTextColor(background)),
              }}
            >
              <button
                type="button"
                disabled={trash && !selected}
                aria-pressed={selected ? isSelected : undefined}
                onClick={() => (selected ? onSelect(note.id) : onOpen(note.id))}
                className="block w-full p-3 text-start enabled:active:bg-black/5"
              >
                <span className="flex items-center gap-1 pe-9">
                  {note.pinned === 1 && (
                    <span title={t("note.pinned")} aria-label={t("note.pinned")}>
                      <Icon name="pin" className="size-4 shrink-0" />
                    </span>
                  )}

                  <span dir="auto" className="min-w-0 flex-1 truncate font-semibold">
                    {note.title || t("note.untitled")}
                  </span>

                  <TaskBadge content={note.content} />
                </span>

                {previewLines(note.content_text).map((line, i) => (
                  <span key={i} dir="auto" className="mt-0.5 block truncate text-sm opacity-80">
                    {line}
                  </span>
                ))}

                <span className="mt-1 block">
                  <TagChips ids={noteTags.get(note.id)} tags={tags} />
                </span>
              </button>

              {selected ? (
                isSelected && (
                  <span className="pointer-events-none absolute end-2 top-2 flex size-7 items-center justify-center rounded-full bg-accent text-on-accent">
                    <Icon name="check" className="size-4" />
                  </span>
                )
              ) : (
                <button
                  type="button"
                  aria-label={t("note.menu")}
                  onClick={(e) => menu.open(e, note)}
                  className="absolute end-0 top-0 flex size-11 items-center justify-center rounded-full active:bg-black/10"
                >
                  <Icon name="more" className="size-5" />
                </button>
              )}

              {trash && !selected && (
                <div className="flex flex-wrap gap-1 px-2 pb-2 text-sm">
                  <button
                    type="button"
                    className="inline-flex min-h-11 items-center gap-1 rounded px-2 active:bg-black/10"
                    onClick={() => void changeNote(note, { trashed_at: null })}
                  >
                    <Icon name="restore" className="size-4" />

                    {t("manager.restore")}
                  </button>

                  <ConfirmButton
                    className="inline-flex min-h-11 items-center gap-1 rounded px-2 active:bg-black/10"
                    title={t("confirm.deleteNote.title")}
                    message={t("confirm.deleteNote.message")}
                    action={t("manager.deleteForever")}
                    onConfirm={() => void deleteNoteForever(note.id)}
                  >
                    <Icon name="trash" className="size-4" />

                    {t("manager.deleteForever")}
                  </ConfirmButton>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {menu.element}
    </>
  );
}

/** Full-screen editor for one note. */
function MobileEditor(props: { note: Note; onClose: () => void; onOpenNote: (id: string) => void }) {
  const { note, onClose, onOpenNote } = props;

  const t = useT();

  const dark = useSettings((s) => s.dark);

  const palette = useSettings((s) => s.prefs.palette);

  const { editor, save } = useNoteEditor(note, { onPick: openPalette, onOpen: onOpenNote });

  const [menuOpen, setMenuOpen] = useState(false);

  const [renaming, setRenaming] = useState(false);

  /** The text being filled in; null while the form is closed. */
  const [filling, setFilling] = useState<string | null>(null);

  const fillIn = () => editor && setFilling(textToFill(editor.state));

  const [reminder, setReminder] = useState<Reminder | null>(null);

  const [isDue, setIsDue] = useState(false);

  useEffect(() => () => save.flush(), [save]);

  // Leaving the app: save what was just typed, so the sync that runs on the way out can send it.
  useEffect(() => {
    const flush = () => document.visibilityState === "hidden" && save.flush();

    document.addEventListener("visibilitychange", flush);

    return () => document.removeEventListener("visibilitychange", flush);
  }, [save]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = () =>
      void getActiveReminder(note.id).then((r) => {
        clearTimeout(timer);

        setReminder(r);

        const wait = r === null ? Infinity : dueAt(r) - Date.now();

        setIsDue(wait <= 0);

        // Shows the banner when it comes due while the note is open (timers cap at ~24 days).
        if (wait > 0 && wait < 2 ** 31) {
          timer = setTimeout(load, wait);
        }
      });

    load();

    const off = onChange((c) => c.type === "reminder" && load());

    return () => {
      clearTimeout(timer);

      void off.then((unlisten) => unlisten());
    };
  }, [note.id]);

  const background = colorHex(note.color, dark, palette);

  return (
    <div
      className="flex h-full flex-col"
      style={{ backgroundColor: background, color: note.text_color ?? readableTextColor(background) }}
    >
      <header className="flex shrink-0 items-center gap-1 bg-black/10 px-1 py-1">
        <button
          type="button"
          className={iconButton}
          aria-label={t("mobile.back")}
          onClick={() => {
            save.flush();

            onClose();
          }}
        >
          <Icon name="back" className="size-5" />
        </button>

        {/* Tapping the title renames the note. */}
        <button
          type="button"
          dir="auto"
          title={t("note.rename")}
          onClick={() => setRenaming(true)}
          className="min-h-12 min-w-0 flex-1 truncate rounded px-1 text-start font-semibold active:bg-black/10"
        >
          {note.title || t("note.untitled")}
        </button>

        {note.locked === 1 && (
          <button
            type="button"
            className={iconButton}
            title={t("note.lockedHint")}
            aria-label={t("note.unlock")}
            onClick={() => void changeNote(note, { locked: 0 })}
          >
            <Icon name="lock" className="size-5" />
          </button>
        )}

        {note.fill_in === 1 && (
          <button
            type="button"
            className={iconButton}
            title={t("fill.open")}
            aria-label={t("fill.open")}
            onClick={fillIn}
          >
            <Icon name="template" className="size-5" />
          </button>
        )}

        <button
          type="button"
          className={iconButton}
          aria-label={t("note.menu")}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(!menuOpen)}
        >
          <Icon name="more" className="size-5" />
        </button>
      </header>

      {isDue && reminder && <ReminderBanner reminder={reminder} />}

      {note.has_conflict === 1 && <ConflictBanner noteId={note.id} currentText={note.content_text} />}

      {editor && menuOpen && (
        <div className="flex min-h-0 flex-1 text-base">
          <NoteMenu
            note={note}
            editor={editor}
            reminder={reminder}
            onBack={() => setMenuOpen(false)}
            onOpenNote={onOpenNote}
            onFill={fillIn}
            onTrash={() => {
              save.flush();

              void changeNote(note, { trashed_at: Date.now() }, "undo.trashed");

              onClose();
            }}
            onArchive={() => {
              save.flush();

              void (note.archived_at === null
                ? changeNote(note, { archived_at: Date.now() }, "undo.archived")
                : changeNote(note, { archived_at: null }));

              onClose();
            }}
          />
        </div>
      )}

      {/* Kept mounted (just hidden) while the menu is open, so menu commands still reach the editor. */}
      <EditorContent
        editor={editor}
        className={`min-h-0 flex-1 overflow-auto px-4 py-3 ${menuOpen ? "hidden" : ""}`}
        style={{
          fontFamily: `"${note.font_family}", "Segoe UI", sans-serif`,
          fontSize: note.font_size + 2,
          ...paperStyle(note.paper, note.text_color ?? readableTextColor(background)),
        }}
      />

      {editor && !menuOpen && note.locked !== 1 && (
        <div className="shrink-0 border-t border-black/10 px-2 py-1">
          <Toolbar editor={editor} note={note} />
        </div>
      )}

      {filling !== null && <FillDialog text={filling} onClose={() => setFilling(null)} />}

      {renaming && <RenameDialog note={note} onClose={() => setRenaming(false)} />}

      {editor && <LinkPicker editor={editor} noteId={note.id} />}

      {editor && <ImageDialog editor={editor} />}
    </div>
  );
}
