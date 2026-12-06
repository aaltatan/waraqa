import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import { Icon } from "../../lib/Icon";
import type { Note } from "../notes/notes";
import { previewLines } from "../notes/notes";
import { saveDevice, useSettings, useT } from "../settings/settings";
import { SEARCH_METHODS, searchWith, type SearchMethod } from "./methods";

export const usePalette = create<{ open: boolean }>(() => ({ open: false }));

export const openPalette = () => usePalette.setState({ open: true });

export const closePalette = () => usePalette.setState({ open: false });

/** Results shown at once; type more to narrow them down. */
const MAX_RESULTS = 50;

/**
 * Search every note (not the trash) with one of seven methods and open one: Ctrl+K in the
 * Notes Manager, the search hotkey from anywhere, the search button on Android.
 */
export function Palette({ notes, onOpen }: { notes: Note[]; onOpen: (id: string) => void }) {
  const t = useT();

  const open = usePalette((s) => s.open);

  const method = useSettings((s) => s.device.searchMethod);

  const dialog = useRef<HTMLDialogElement>(null);

  const [query, setQuery] = useState("");

  const [active, setActive] = useState(0);

  // Typing stays quick: the search runs on the deferred text, behind the keystrokes.
  const deferred = useDeferredValue(query);

  const results = useMemo(() => {
    const live = notes.filter((n) => n.trashed_at === null);

    const byId = new Map(live.map((n) => [n.id, n]));

    return searchWith(method, deferred, live)
      .slice(0, MAX_RESULTS)
      .flatMap((id) => byId.get(id) ?? []);
  }, [notes, method, deferred]);

  useEffect(() => {
    const d = dialog.current;

    if (open && d && !d.open) {
      setQuery("");

      setActive(0);

      d.showModal();
    }

    if (!open && d?.open) {
      d.close();
    }
  }, [open]);

  useEffect(() => {
    document.getElementById(`palette-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const pick = (id: string | undefined) => {
    if (id) {
      closePalette();

      onOpen(id);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();

      const step = e.key === "ArrowDown" ? 1 : -1;

      setActive((i) => (results.length === 0 ? 0 : (i + step + results.length) % results.length));
    } else if (e.key === "Enter") {
      e.preventDefault();

      pick(results[active]?.id);
    }
  };

  return (
    <dialog
      ref={dialog}
      aria-label={t("palette.title")}
      className="m-auto mt-[10vh] w-[min(36rem,calc(100vw-1rem))] rounded-lg bg-white p-0 text-start text-gray-900 shadow-xl backdrop:bg-black/40"
      onClick={(e) => e.target === e.currentTarget && closePalette()}
      onClose={closePalette}
    >
      <div className="flex items-center gap-2 border-b border-gray-200 px-3">
        <Icon name="search" className="size-4 shrink-0 text-gray-500" />

        <input
          autoFocus
          dir="auto"
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-results"
          aria-activedescendant={results.length > 0 ? `palette-${active}` : undefined}
          aria-label={t("palette.title")}
          placeholder={t("palette.placeholder")}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);

            setActive(0);
          }}
          onKeyDown={onKeyDown}
          className="min-w-0 flex-1 py-3 outline-none"
        />

        <select
          aria-label={t("palette.method")}
          title={t(`palette.hint.${method}`)}
          value={method}
          onChange={(e) => void saveDevice({ searchMethod: e.target.value as SearchMethod })}
          className="max-w-36 rounded border border-gray-300 bg-white px-1 py-1 text-sm"
        >
          {SEARCH_METHODS.map((m) => (
            <option key={m} value={m}>
              {t(`palette.method.${m}`)}
            </option>
          ))}
        </select>
      </div>

      <p className="px-3 pt-2 text-xs text-gray-500">{t(`palette.hint.${method}`)}</p>

      <ul id="palette-results" role="listbox" className="max-h-[min(55vh,26rem)] overflow-auto p-1">
        {results.map((note, i) => (
          <li
            key={note.id}
            id={`palette-${i}`}
            role="option"
            aria-selected={i === active}
            onMouseMove={() => setActive(i)}
            onClick={() => pick(note.id)}
            className="cursor-pointer rounded px-2 py-1.5 aria-selected:bg-gray-100"
          >
            <bdi className="block truncate font-medium">{note.title || t("note.untitled")}</bdi>

            <bdi className="block truncate text-xs text-gray-500">
              {note.archived_at !== null && `${t("manager.archive")} · `}

              {previewLines(note.content_text)[0] ?? ""}
            </bdi>
          </li>
        ))}
      </ul>

      {results.length === 0 && <p className="px-3 pb-3 text-sm text-gray-500">{t("palette.empty")}</p>}
    </dialog>
  );
}
