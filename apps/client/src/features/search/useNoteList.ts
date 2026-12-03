import { useEffect, useState } from "react";
import { debounce } from "../../lib/debounce";
import { onChange } from "../../lib/events";
import type { Note } from "../notes/notes";
import { listPending } from "../reminders/reminders";
import { useSettings } from "../settings/settings";
import { listNoteTags, listTags, type Tag } from "../tags/tags";
import { filterNotes, NO_FILTERS, sortNotes, type Filters } from "./filter";
import { searchNotes } from "./search";

type Meta = { tags: Tag[]; noteTags: Map<string, string[]>; withReminder: Set<string> };

/** Search, filter and sort state for a note list, shared by the Notes Manager and the phone. */
export function useNoteList() {
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);

  const sortBy = useSettings((s) => s.device.sortBy);

  const [matches, setMatches] = useState<Set<string> | null>(null);

  const [meta, setMeta] = useState<Meta>({ tags: [], noteTags: new Map(), withReminder: new Set() });

  useEffect(() => {
    const load = debounce(() => {
      void Promise.all([listTags(), listNoteTags(), listPending()]).then(([tags, noteTags, pending]) =>
        setMeta({ tags, noteTags, withReminder: new Set(pending.map((r) => r.note_id)) }),
      );
    }, 150);

    load();

    const unlisten = onChange((c) => (c.type === "note" || c.type === "tag" || c.type === "reminder") && load());

    return () => {
      load.cancel();

      void unlisten.then((f) => f());
    };
  }, []);

  useEffect(() => {
    let current = true;

    const run = debounce(() => {
      void searchNotes(filters.query).then((ids) => current && setMatches(ids));
    }, 150);

    run();

    // An edited or synced note may start or stop matching.
    const unlisten = onChange((c) => c.type === "note" && filters.query.trim() !== "" && run());

    return () => {
      current = false;

      run.cancel();

      void unlisten.then((f) => f());
    };
  }, [filters.query]);

  const apply = (notes: Note[]) => sortNotes(filterNotes(notes, filters, { matches, ...meta }), sortBy);

  return { filters, setFilters, apply, tags: meta.tags, noteTags: meta.noteTags };
}
