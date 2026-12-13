import { useEffect, useState } from "react";
import { z } from "zod";
import { select } from "../../db";
import { noteLinkHref } from "../../editor/noteLink";
import { Icon } from "../../lib/Icon";
import { useT } from "../settings/settings";

const Source = z.object({ id: z.string(), title: z.string() });

/** In the note menu: the notes that link to this one. Shows nothing when there are none. */
export function Backlinks({ noteId, onOpen }: { noteId: string; onOpen: (id: string) => void }) {
  const t = useT();

  const [sources, setSources] = useState<z.infer<typeof Source>[]>([]);

  useEffect(() => {
    void select(
      Source,
      `SELECT id, title FROM notes
       WHERE instr(content, $1) > 0 AND id <> $2 AND trashed_at IS NULL AND archived_at IS NULL
       ORDER BY updated_at DESC`,
      [noteLinkHref(noteId), noteId],
    ).then(setSources);
  }, [noteId]);

  if (sources.length === 0) {
    return null;
  }

  return (
    <div className="space-y-0.5">
      <div className="flex items-center gap-1 opacity-70">
        <Icon name="link" className="size-3" />

        {t("link.backlinks")}
      </div>

      <ul>
        {sources.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              dir="auto"
              onClick={() => onOpen(s.id)}
              className="max-w-full truncate py-0.5 underline hover:no-underline"
            >
              {s.title || t("note.untitled")}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
