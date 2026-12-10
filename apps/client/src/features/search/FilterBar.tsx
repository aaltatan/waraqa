import { useState } from "react";
import { Icon } from "../../lib/Icon";
import { isMobile } from "../../lib/platform";
import { PALETTE_NAMES } from "../notes/colors";
import { saveDevice, useSettings, useT } from "../settings/settings";
import type { Tag } from "../tags/tags";
import { isFiltered, NO_FILTERS, SORTS, type Filters } from "./filter";

/** Search box, tag / color / reminder filters and sort order above a note list. */
export function FilterBar(props: {
  filters: Filters;
  onChange: (filters: Filters) => void;
  tags: Tag[];
  className?: string;
}) {
  const t = useT();

  const sortBy = useSettings((s) => s.device.sortBy);

  const layout = useSettings((s) => s.device.managerLayout);

  const { filters } = props;

  // On a phone the filters fold away behind a button, so the notes start near the top.
  const [open, setOpen] = useState(!isMobile);

  const set = (patch: Partial<Filters>) => props.onChange({ ...filters, ...patch });

  const narrowed = filters.tagId !== null || filters.color !== null || filters.hasReminder;

  const field = "rounded border border-gray-300 bg-white px-2 py-1";

  return (
    <div className={`flex flex-wrap items-center gap-2 ${props.className ?? ""}`}>
      <input
        type="search"
        dir="auto"
        enterKeyHint="search"
        value={filters.query}
        placeholder={t("search.placeholder")}
        aria-label={t("search.placeholder")}
        onChange={(e) => set({ query: e.target.value })}
        className={`min-w-40 flex-1 ${field} ${isMobile ? "py-2" : ""}`}
      />

      {isMobile && (
        <button
          type="button"
          aria-expanded={open}
          aria-label={t("search.filters")}
          title={t("search.filters")}
          onClick={() => setOpen(!open)}
          className={`relative flex size-11 items-center justify-center rounded border border-gray-300 ${open ? "bg-gray-200" : "bg-white"}`}
        >
          <Icon name="filter" className="size-5" />

          {narrowed && <span className="absolute end-1.5 top-1.5 size-2 rounded-full bg-gray-900" />}
        </button>
      )}

      {open && (
        <>
          {props.tags.length > 0 && (
            <select
              aria-label={t("note.tags")}
              value={filters.tagId ?? ""}
              onChange={(e) => set({ tagId: e.target.value || null })}
              className={field}
            >
              <option value="">{t("search.anyTag")}</option>

              {props.tags.map((tag) => (
                <option key={tag.id} value={tag.id}>
                  {tag.name}
                </option>
              ))}
            </select>
          )}

          <select
            aria-label={t("note.color")}
            value={filters.color ?? ""}
            onChange={(e) => set({ color: e.target.value || null })}
            className={field}
          >
            <option value="">{t("search.anyColor")}</option>

            {PALETTE_NAMES.map((name) => (
              <option key={name} value={name}>
                {t(`color.${name}`)}
              </option>
            ))}
          </select>

          <label className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={filters.hasReminder}
              onChange={(e) => set({ hasReminder: e.target.checked })}
            />

            {t("search.hasReminder")}
          </label>

          <select
            aria-label={t("search.sort")}
            title={t("search.sort")}
            value={sortBy}
            onChange={(e) => void saveDevice({ sortBy: SORTS.find((s) => s === e.target.value) ?? "updated" })}
            className={field}
          >
            {SORTS.map((s) => (
              <option key={s} value={s}>
                {t(`sort.${s}`)}
              </option>
            ))}
          </select>

          {!isMobile && (
            <button
              type="button"
              title={layout === "grid" ? t("manager.listView") : t("manager.gridView")}
              aria-label={layout === "grid" ? t("manager.listView") : t("manager.gridView")}
              onClick={() => void saveDevice({ managerLayout: layout === "grid" ? "list" : "grid" })}
              className="rounded p-1.5 text-gray-600 hover:bg-gray-200"
            >
              <Icon name={layout === "grid" ? "list" : "grid"} />
            </button>
          )}
        </>
      )}

      {isFiltered(filters) && (
        <button
          type="button"
          onClick={() => props.onChange(NO_FILTERS)}
          className="inline-flex items-center gap-1 rounded px-2 py-1 text-gray-600 hover:bg-gray-200 active:bg-gray-200"
        >
          <Icon name="close" />

          {t("search.clear")}
        </button>
      )}
    </div>
  );
}
