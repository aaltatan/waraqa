import { useEffect, useState } from "react";
import { debounce } from "../../lib/debounce";
import { onChange } from "../../lib/events";
import { listGroups, type Group } from "../groups/groups";
import { getNote, listNotes, type Note } from "./notes";

/** The list with one note replaced, added or (null) removed, newest first like listNotes. */
export function patchNotes(notes: Note[], id: string, note: Note | null): Note[] {
  const rest = notes.filter((n) => n.id !== id);

  if (!note) {
    return rest;
  }

  return [...rest, note].sort((x, y) => y.updated_at - x.updated_at);
}

/**
 * All notes and groups, kept current from change events. An event naming one note re-reads only that
 * note (typing saves every few hundred ms); one without an id re-reads the whole list.
 */
export function useNotes() {
  const [notes, setNotes] = useState<Note[]>([]);

  const [groups, setGroups] = useState<Group[]>([]);

  // False until the first read comes back, so an empty list isn't mistaken for "no notes yet".
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let all = true;

    let groupsChanged = true;

    const ids = new Set<string>();

    const load = debounce(() => {
      if (all) {
        void listNotes().then((rows) => {
          setNotes(rows);

          setLoaded(true);
        });
      } else {
        for (const id of ids) {
          void getNote(id).then((note) => setNotes((list) => patchNotes(list, id, note)));
        }
      }

      if (groupsChanged) {
        void listGroups().then(setGroups);
      }

      all = false;

      groupsChanged = false;

      ids.clear();
    }, 150);

    load();

    const unlisten = onChange((c) => {
      if (c.type === "group") {
        groupsChanged = true;
      } else if (c.type !== "note") {
        return;
      } else {
        const changed = c.ids ?? (c.id ? [c.id] : null);

        if (changed) {
          changed.forEach((id) => ids.add(id));
        } else {
          all = true;
        }
      }

      load();
    });

    return () => {
      load.cancel();

      void unlisten.then((f) => f());
    };
  }, []);

  return { notes, groups, loaded };
}
