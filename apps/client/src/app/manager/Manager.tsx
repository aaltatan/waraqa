import { useEffect, useRef, useState, type DragEvent, type MouseEvent, type ReactNode } from "react";
import { archiveNote, closeNotes, openNote, showGroup, trashNote, newNote } from "../../features/desktop/desktop";
import { createGroup, deleteGroup, renameGroup, type Group } from "../../features/groups/groups";
import { colorHex, paperStyle, readableTextColor } from "../../features/notes/colors";
import { emptyTrash, previewLines, type Note } from "../../features/notes/notes";
import { TaskBadge } from "../../features/notes/TaskBadge";
import { useNotes } from "../../features/notes/useNotes";
import { useBulkMenu, useCardMenu } from "../../features/notes/useCardMenu";
import { changeNote, useUndoKeys } from "../../features/notes/undo";
import { UndoToast } from "../../features/notes/UndoToast";
import { TemplatePicker } from "../../features/notes/TemplatePicker";
import { RemindersList } from "../../features/reminders/RemindersList";
import { isFiltered, NO_FILTERS, orderAt } from "../../features/search/filter";
import { FilterBar } from "../../features/search/FilterBar";
import { openPalette, Palette } from "../../features/search/Palette";
import { useNoteList } from "../../features/search/useNoteList";
import { SettingsView } from "../../features/settings/SettingsView";
import { useSettings, useT } from "../../features/settings/settings";
import { SyncStatusLine } from "../../features/sync/SyncSection";
import { TagChips } from "../../features/tags/TagEditor";
import type { Tag } from "../../features/tags/tags";
import { ConfirmButton, useConfirm } from "../../lib/ConfirmButton";
import { useContextMenu, type MenuItem } from "../../lib/ContextMenu";
import { Empty } from "../../lib/Empty";
import { Icon } from "../../lib/Icon";
import { setView, useManagerView } from "./view";

const button = "inline-flex items-center gap-1.5 rounded px-3 py-1.5 hover:bg-gray-200";

/** Drag-and-drop type for a note card being dragged onto a group, or onto another card (manual sort). */
const NOTE_DRAG = "application/x-waraqa-note";

const primary = "inline-flex items-center gap-1.5 rounded bg-accent px-3 py-1.5 text-on-accent hover:bg-accent/85";

export default function Manager() {
  const t = useT();

  const { view } = useManagerView();

  const { notes, groups, loaded } = useNotes();

  useUndoKeys();

  // Ctrl+K: the note finder, as in editors and browsers.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();

        openPalette();
      }

      // Ctrl+N: a new note in the group that is open.
      if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "n" && view.kind === "notes") {
        e.preventDefault();

        void newNote(view.group);
      }
    };

    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
  }, [view]);

  const visibleGroup = useSettings((s) => s.device.visibleGroup);

  const dark = useSettings((s) => s.dark);

  const palette = useSettings((s) => s.prefs.palette);

  const [newGroupName, setNewGroupName] = useState<string | null>(null);

  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);

  const menu = useContextMenu();

  const confirm = useConfirm();

  const newGroupItem: MenuItem = { label: t("manager.newGroup"), icon: "plus", onSelect: () => setNewGroupName("") };

  const groupMenu = (g: Group): MenuItem[] => [
    newGroupItem,
    { label: t("manager.rename"), icon: "edit", onSelect: () => setRenaming({ id: g.id, name: g.name }) },
    {
      label: t("manager.deleteGroup"),
      icon: "trash",
      danger: true,
      onSelect: () =>
        confirm.ask({
          title: t("confirm.deleteGroup.title", { name: g.name }),
          message: t("confirm.deleteGroup.message"),
          action: t("manager.deleteGroup"),
          onConfirm: () => {
            if (visibleGroup === g.id) {
              void showGroup(null);
            }

            void deleteGroup(g.id).then(() => isNotes(g.id) && setView({ kind: "notes" }));
          },
        }),
    },
  ];

  const list = useNoteList();

  // Locating a note shows every note, so its card isn't filtered out.
  const locating = useManagerView((s) => s.locate);

  const { setFilters } = list;

  useEffect(() => {
    if (locating) {
      setFilters(NO_FILTERS);
    }
  }, [locating, setFilters]);

  const active = notes.filter((n) => n.trashed_at === null && n.archived_at === null);

  const archived = notes.filter((n) => n.trashed_at === null && n.archived_at !== null);

  const trashed = notes.filter((n) => n.trashed_at !== null);

  const filtered = isFiltered(list.filters);

  // Cards can be dragged into order only while the whole list shows, in that order.
  const reorder = useSettings((s) => s.device.sortBy) === "manual" && !filtered;

  const cards = { tags: list.tags, noteTags: list.noteTags, groups, loaded };

  const filterBar = <FilterBar filters={list.filters} onChange={list.setFilters} tags={list.tags} className="mb-4" />;

  // Ctrl+F jumps to the search box, as in most desktop apps.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "f") {
        const search = document.querySelector<HTMLInputElement>('input[type="search"]');

        if (search) {
          e.preventDefault();

          search.focus();

          search.select();
        }
      }
    };

    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const navItem = (selected: boolean) =>
    `flex w-full items-center gap-2 rounded px-2 py-1.5 text-start hover:bg-gray-200 ${selected ? "bg-gray-200 font-semibold" : ""}`;

  const isNotes = (group: string | null | undefined) => view.kind === "notes" && view.group === group;

  // The group a note card is being dragged over: an id, or "" for No group.
  const [dropTarget, setDropTarget] = useState<string | null>(null);

  /** Lets a sidebar entry take a dragged note card, moving the note into `groupId`. */
  const dropInto = (groupId: string | null) => ({
    onDragOver: (e: DragEvent) => {
      if (e.dataTransfer.types.includes(NOTE_DRAG)) {
        e.preventDefault();

        setDropTarget(groupId ?? "");
      }
    },
    onDragLeave: () => setDropTarget(null),
    onDrop: (e: DragEvent) => {
      setDropTarget(null);

      const note = notes.find((n) => n.id === e.dataTransfer.getData(NOTE_DRAG));

      if (note) {
        void changeNote(note, { group_id: groupId });
      }
    },
  });

  const dropRing = (groupId: string | null) => (dropTarget === (groupId ?? "") ? "ring-2 ring-accent" : "");

  // Like Simple Sticky Notes: picking a group also puts that group on the desktop.
  // All notes only filters the list; the tray's Show group ▸ All notes widens the desktop.
  const pickGroup = (group: string) => {
    setView({ kind: "notes", group });

    if (group !== visibleGroup) {
      void showGroup(group);
    }
  };

  return (
    <div className="flex h-full bg-gray-50 font-sans text-sm text-gray-900">
      <nav
        className="flex w-56 shrink-0 flex-col gap-0.5 overflow-auto border-e border-gray-200 p-3"
        onContextMenu={(e) => menu.open(e, [newGroupItem])}
      >
        <button type="button" className={`${navItem(false)} mb-1 text-gray-600`} onClick={openPalette}>
          <Icon name="search" />

          <span className="flex-1">{t("palette.open")}</span>
        </button>

        <button type="button" className={navItem(isNotes(undefined))} onClick={() => setView({ kind: "notes" })}>
          <Icon name="note" />

          <span className="flex-1">{t("manager.allNotes")}</span>

          <span className="text-gray-500">{active.length}</span>
        </button>

        <button
          type="button"
          className={`${navItem(isNotes(null))} ${dropRing(null)}`}
          onClick={() => setView({ kind: "notes", group: null })}
          {...dropInto(null)}
        >
          <Icon name="inbox" />

          <span className="flex-1">{t("manager.ungrouped")}</span>

          <span className="text-gray-500">{active.filter((n) => n.group_id === null).length}</span>
        </button>

        <div className="mt-4 mb-1 flex items-center ps-2">
          <h2 className="flex-1 text-xs font-semibold text-gray-500">{t("manager.groups")}</h2>

          <button
            type="button"
            className="rounded p-1 text-gray-500 hover:bg-gray-200 hover:text-gray-900"
            title={t("manager.newGroup")}
            aria-label={t("manager.newGroup")}
            onClick={() => setNewGroupName("")}
          >
            <Icon name="plus" />
          </button>
        </div>

        {groups.map((g) =>
          renaming?.id === g.id ? (
            <form
              key={g.id}
              onSubmit={(e) => {
                e.preventDefault();

                if (renaming.name.trim()) {
                  void renameGroup(g.id, renaming.name.trim());
                }

                setRenaming(null);
              }}
            >
              <input
                autoFocus
                dir="auto"
                value={renaming.name}
                onChange={(e) => setRenaming({ id: g.id, name: e.target.value })}
                onBlur={() => setRenaming(null)}
                onKeyDown={(e) => e.key === "Escape" && setRenaming(null)}
                className="w-full rounded border border-gray-300 bg-white px-2 py-1"
              />
            </form>
          ) : (
            <button
              key={g.id}
              type="button"
              className={`${navItem(isNotes(g.id))} ${dropRing(g.id)}`}
              onClick={() => pickGroup(g.id)}
              onContextMenu={(e) => menu.open(e, groupMenu(g))}
              {...dropInto(g.id)}
            >
              <span style={{ color: colorHex(g.color, dark, palette) }}>
                <Icon name="folder" />
              </span>

              <span className="flex-1 truncate">{g.name}</span>

              {visibleGroup === g.id && (
                <span title={t("manager.shownOnDesktop")} aria-label={t("manager.shownOnDesktop")}>
                  <Icon name="eye" />
                </span>
              )}

              <span className="text-gray-500">{active.filter((n) => n.group_id === g.id).length}</span>
            </button>
          ),
        )}

        {newGroupName !== null && (
          <form
            onSubmit={(e) => {
              e.preventDefault();

              if (newGroupName.trim()) {
                void createGroup(newGroupName.trim()).then((id) => setView({ kind: "notes", group: id }));
              }

              setNewGroupName(null);
            }}
          >
            <input
              autoFocus
              dir="auto"
              value={newGroupName}
              placeholder={t("manager.groupName")}
              onChange={(e) => setNewGroupName(e.target.value)}
              onBlur={() => setNewGroupName(null)}
              onKeyDown={(e) => e.key === "Escape" && setNewGroupName(null)}
              className="w-full rounded border border-gray-300 bg-white px-2 py-1"
            />
          </form>
        )}

        <div className="mt-auto space-y-0.5 pt-4">
          <button
            type="button"
            className={navItem(view.kind === "reminders")}
            onClick={() => setView({ kind: "reminders" })}
          >
            <Icon name="bell" />

            <span className="flex-1">{t("reminders.title")}</span>
          </button>

          <button
            type="button"
            className={navItem(view.kind === "archive")}
            onClick={() => setView({ kind: "archive" })}
          >
            <Icon name="archive" />

            <span className="flex-1">{t("manager.archive")}</span>

            <span className="text-gray-500">{archived.length}</span>
          </button>

          <button type="button" className={navItem(view.kind === "trash")} onClick={() => setView({ kind: "trash" })}>
            <Icon name="trash" />

            <span className="flex-1">{t("manager.trash")}</span>

            <span className="text-gray-500">{trashed.length}</span>
          </button>

          <button
            type="button"
            className={navItem(view.kind === "settings")}
            onClick={() => setView({ kind: "settings" })}
          >
            <Icon name="settings" />

            {t("manager.settings")}
          </button>

          <SyncStatusLine className="px-2 pt-2" />
        </div>
      </nav>

      <main className="flex min-w-0 flex-1 flex-col overflow-auto p-5">
        {view.kind === "settings" && (
          <>
            <h1 className="mb-6 text-xl font-semibold">{t("manager.settings")}</h1>

            <SettingsView />
          </>
        )}

        {view.kind === "reminders" && (
          <>
            <h1 className="mb-4 text-xl font-semibold">{t("reminders.title")}</h1>

            <RemindersList
              notes={notes}
              actions={{ open: (id) => void openNote(id), archive: archiveNote, trash: trashNote }}
            />
          </>
        )}

        {view.kind === "trash" && (
          <>
            <header className="mb-4 flex items-center gap-2">
              <h1 className="flex-1 text-xl font-semibold">{t("manager.trash")}</h1>

              {trashed.length > 0 && (
                <ConfirmButton
                  className={`${button} text-red-700`}
                  title={t("confirm.emptyTrash.title")}
                  message={t("confirm.emptyTrash.message", { count: trashed.length })}
                  action={t("manager.emptyTrash")}
                  onConfirm={() => void emptyTrash()}
                >
                  <Icon name="trash" />

                  {t("manager.emptyTrash")}
                </ConfirmButton>
              )}
            </header>

            <NoteGrid
              notes={trashed}
              empty={<Empty icon="trash" text={t("manager.trashEmpty")} />}
              {...cards}
              mode="trash"
            />
          </>
        )}

        {view.kind === "archive" && (
          <>
            <h1 className="mb-4 text-xl font-semibold">{t("manager.archive")}</h1>

            {filterBar}

            <NoteGrid
              notes={list.apply(archived)}
              empty={
                filtered ? (
                  <Empty icon="search" text={t("search.none")} />
                ) : (
                  <Empty icon="archive" text={t("manager.archiveEmpty")} />
                )
              }
              {...cards}
              mode="archive"
            />
          </>
        )}

        {view.kind === "notes" && (
          <GroupNotes
            group={groups.find((g) => g.id === view.group)}
            groupFilter={view.group}
            notes={list.apply(view.group === undefined ? active : active.filter((n) => n.group_id === view.group))}
            empty={
              filtered ? (
                <Empty icon="search" text={t("search.none")} />
              ) : (
                <Empty icon="note" text={t("manager.empty")}>
                  <button type="button" className={primary} onClick={() => void newNote(view.group)}>
                    <Icon name="plus" />

                    {t("manager.newNote")}
                  </button>
                </Empty>
              )
            }
            filterBar={filterBar}
            cards={cards}
            reorder={reorder}
          />
        )}
      </main>

      {menu.element}

      {confirm.element}

      <Palette notes={notes} onOpen={(id) => void openNote(id)} />

      <UndoToast />
    </div>
  );
}

function GroupNotes(props: {
  group: Group | undefined;
  groupFilter: string | null | undefined;
  notes: Note[];
  empty: ReactNode;
  filterBar: ReactNode;
  cards: CardContext;
  reorder: boolean;
}) {
  const t = useT();

  const { group } = props;

  const title = group ? group.name : props.groupFilter === null ? t("manager.ungrouped") : t("manager.allNotes");

  return (
    <>
      <header className="mb-4 flex flex-wrap items-center gap-2">
        <h1 dir="auto" className="flex-1 truncate text-xl font-semibold">
          {title}
        </h1>

        <TemplatePicker
          className="rounded border border-gray-300 bg-white px-2 py-1.5"
          onPick={(template) => void newNote(props.groupFilter, template)}
        />

        <button type="button" className={primary} title="Ctrl+N" onClick={() => void newNote(props.groupFilter)}>
          <Icon name="plus" />

          {t("manager.newNote")}
        </button>
      </header>

      {props.filterBar}

      <NoteGrid notes={props.notes} empty={props.empty} {...props.cards} reorder={props.reorder} />
    </>
  );
}

type CardContext = { groups: Group[]; tags: Tag[]; noteTags: Map<string, string[]>; loaded: boolean };
function NoteGrid({
  notes,
  empty,
  groups,
  tags,
  noteTags,
  loaded,
  mode = "notes",
  reorder = false,
}: CardContext & {
  notes: Note[];
  empty: ReactNode;
  mode?: "notes" | "archive" | "trash";
  /** Manual sort: dropping a card on another puts it in that card's place. */
  reorder?: boolean;
}) {
  const trash = mode === "trash";

  const t = useT();

  const lang = useSettings((s) => s.prefs.language);

  const dark = useSettings((s) => s.dark);

  const palette = useSettings((s) => s.prefs.palette);

  // One row per note (title, first line, group, date) instead of cards; the toggle is in the filter bar.
  const list = useSettings((s) => s.device.managerLayout === "list");

  // The located note's card scrolls into view and is outlined for a moment.
  const locating = useManagerView((s) => s.locate);

  const flash = useManagerView((s) => s.flash);

  useEffect(() => {
    if (!locating || !notes.some((n) => n.id === locating)) {
      return;
    }

    useManagerView.setState({ locate: null, flash: locating });

    document.getElementById(`card-${locating}`)?.scrollIntoView({ block: "center" });
  }, [locating, notes]);

  useEffect(() => {
    if (!flash) {
      return;
    }

    const timer = setTimeout(() => useManagerView.setState({ flash: null }), 2000);

    return () => clearTimeout(timer);
  }, [flash]);

  const menu = useCardMenu(
    mode,
    { open: (id) => void openNote(id), archive: archiveNote, trash: trashNote },
    reorder ? notes : [],
  );

  // The card another one is being dragged over.
  const [dropCard, setDropCard] = useState<string | null>(null);

  const dropOn = (target: Note) => ({
    onDragOver: (e: DragEvent) => {
      if (e.dataTransfer.types.includes(NOTE_DRAG)) {
        e.preventDefault();

        setDropCard(target.id);
      }
    },
    onDragLeave: () => setDropCard(null),
    onDrop: (e: DragEvent) => {
      setDropCard(null);

      const moved = notes.find((n) => n.id === e.dataTransfer.getData(NOTE_DRAG));

      const sort_order = moved ? orderAt(notes, moved, target) : null;

      if (moved && sort_order !== null) {
        void changeNote(moved, { sort_order });
      }
    },
  });

  // Ctrl+click selects cards, Shift+click a range from the last one clicked. Only cards shown count.
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

  const anchor = useRef<string | null>(null);

  const picked = notes.filter((n) => selected.has(n.id));

  const selecting = picked.length > 0;

  const clear = () => setSelected(new Set());

  const bulk = useBulkMenu(mode, groups, clear, closeNotes);

  // Ctrl+A selects every card shown, Esc ends the selection (both outside text fields).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target;

      if (target instanceof HTMLElement && (target.isContentEditable || target.closest("input, textarea, select"))) {
        return;
      }

      if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "a" && notes.length > 0) {
        e.preventDefault();

        setSelected(new Set(notes.map((n) => n.id)));
      } else if (e.key === "Escape") {
        setSelected(new Set());
      }
    };

    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
  }, [notes]);

  function onCardClick(e: MouseEvent, note: Note) {
    const from = anchor.current === null ? -1 : notes.findIndex((n) => n.id === anchor.current);

    if (e.shiftKey && from !== -1) {
      const to = notes.indexOf(note);

      const range = notes.slice(Math.min(from, to), Math.max(from, to) + 1).map((n) => n.id);

      setSelected((s) => new Set([...s, ...range]));

      return;
    }

    anchor.current = note.id;

    // Archived and trashed notes can't go on the desktop, so a click there selects.
    if (e.ctrlKey || e.metaKey || selecting || mode !== "notes") {
      setSelected((s) => {
        const next = new Set(s);

        if (!next.delete(note.id)) {
          next.add(note.id);
        }

        return next;
      });
    } else {
      void openNote(note.id);
    }
  }

  if (notes.length === 0) {
    return loaded ? empty : null;
  }

  const date = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" });

  const cardButton = "rounded p-1 hover:bg-black/10";

  return (
    <>
      {selecting && (
        <div className="mb-3 flex items-center gap-1 rounded-md bg-gray-200 px-2 py-1">
          <button type="button" className={button} title={`${t("select.clear")} (Esc)`} onClick={clear}>
            <Icon name="close" />
          </button>

          <span className="flex-1 font-semibold">{t("select.count", { count: picked.length })}</span>

          {picked.length < notes.length && (
            <button
              type="button"
              className={button}
              title="Ctrl+A"
              onClick={() => setSelected(new Set(notes.map((n) => n.id)))}
            >
              {t("select.all")}
            </button>
          )}

          <button
            type="button"
            className={button}
            title={t("select.actions")}
            aria-label={t("select.actions")}
            onClick={(e) => bulk.open(e, picked)}
          >
            <Icon name="more" className="size-4" />
          </button>
        </div>
      )}

      <ul className={list ? "flex flex-col gap-1" : "grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-3"}>
        {notes.map((note) => {
          const background = colorHex(note.color, dark, palette);

          const groupName = groups.find((g) => g.id === note.group_id)?.name;

          const isSelected = selected.has(note.id);

          return (
            <li
              key={note.id}
              id={`card-${note.id}`}
              // Archived and trashed notes stay put; drag the others onto a group in the sidebar.
              draggable={mode === "notes"}
              // Right-click on a selected card acts on the whole selection.
              onContextMenu={(e) => (isSelected ? bulk.open(e, picked) : menu.open(e, note))}
              onDragStart={(e) => {
                e.dataTransfer.setData(NOTE_DRAG, note.id);

                e.dataTransfer.effectAllowed = "move";
              }}
              {...(reorder && dropOn(note))}
              // select-none: Shift+click would otherwise highlight the cards' text.
              className={`flex overflow-hidden rounded-md shadow-sm ${list ? "items-center" : "h-44 flex-col"} transition-shadow select-none hover:shadow-md ${isSelected || dropCard === note.id ? "ring-3 ring-accent" : flash === note.id ? "ring-3 ring-amber-500" : "ring-1 ring-black/10"}`}
              style={{
                backgroundColor: background,
                color: note.text_color ?? readableTextColor(background),
                ...paperStyle(note.paper, note.text_color ?? readableTextColor(background)),
              }}
            >
              <button
                type="button"
                title={mode === "notes" && !selecting ? t("manager.open") : undefined}
                aria-pressed={selecting || mode !== "notes" ? isSelected : undefined}
                onClick={(e) => onCardClick(e, note)}
                className={`flex min-h-0 min-w-0 flex-1 text-start hover:bg-black/5 ${list ? "items-center gap-3 px-3 py-1.5" : "flex-col p-3"}`}
              >
                <span className={`flex items-center gap-1 ${list ? "w-2/5 max-w-56 shrink-0" : "w-full"}`}>
                  {note.pinned === 1 && (
                    <span title={t("note.pinned")} aria-label={t("note.pinned")}>
                      <Icon name="pin" className="size-3.5 shrink-0" />
                    </span>
                  )}

                  <span dir="auto" className="min-w-0 flex-1 truncate font-semibold">
                    {note.title || t("note.untitled")}
                  </span>

                  <TaskBadge content={note.content} />

                  {groupName && (
                    <span
                      dir="auto"
                      title={t("note.group")}
                      className="max-w-20 shrink-0 truncate rounded bg-black/10 px-1 text-[0.7rem]"
                    >
                      {groupName}
                    </span>
                  )}
                </span>

                <span className={list ? "min-w-0 flex-1 text-xs opacity-80" : "mt-1 w-full text-xs opacity-80"}>
                  {previewLines(note.content_text)
                    .slice(0, list ? 1 : undefined)
                    .map((line, i) => (
                      <span key={i} dir="auto" className="block truncate">
                        {line}
                      </span>
                    ))}
                </span>

                <span className={list ? "shrink-0" : "mt-auto pt-1"}>
                  <TagChips ids={noteTags.get(note.id)} tags={tags} />
                </span>
              </button>

              <div className={`flex items-center gap-1 px-2 text-xs ${list ? "shrink-0" : "pb-2"}`}>
                <span className={`truncate opacity-75 ${list ? "whitespace-nowrap" : "flex-1"}`}>{date.format(note.updated_at)}</span>

                {trash ? (
                  <>
                    <button
                      type="button"
                      className={cardButton}
                      title={t("manager.restore")}
                      aria-label={t("manager.restore")}
                      onClick={() => void changeNote(note, { trashed_at: null })}
                    >
                      <Icon name="restore" className="size-4" />
                    </button>

                    <button
                      type="button"
                      className={cardButton}
                      title={t("manager.deleteForever")}
                      aria-label={t("manager.deleteForever")}
                      onClick={() => menu.askDeleteForever(note)}
                    >
                      <Icon name="trash" className="size-4" />
                    </button>
                  </>
                ) : (
                  mode === "archive" && (
                    <button
                      type="button"
                      className={cardButton}
                      title={t("note.unarchive")}
                      aria-label={t("note.unarchive")}
                      onClick={() => void changeNote(note, { archived_at: null })}
                    >
                      <Icon name="restore" className="size-4" />
                    </button>
                  )
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {menu.element}

      {bulk.element}
    </>
  );
}
