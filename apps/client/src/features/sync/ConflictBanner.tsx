import { useEffect, useState } from "react";
import { z } from "zod";
import { execute, select } from "../../db";
import { notifyChange } from "../../lib/events";
import { keepVersion } from "../history/history";
import { titleFromText, updateNote } from "../notes/notes";
import { useT } from "../settings/settings";
import { Icon } from "../../lib/Icon";

const Revision = z.object({ content: z.string(), content_text: z.string() });

async function clearConflict(noteId: string) {
  await execute("UPDATE notes SET has_conflict = 0 WHERE id = $1", [noteId]);

  await notifyChange({ type: "note", id: noteId });
}

/** Shown on a note whose body was edited on two devices at once; the other body is in local_revisions. */
export function ConflictBanner({ noteId }: { noteId: string }) {
  const t = useT();

  const [other, setOther] = useState<z.infer<typeof Revision> | null>(null);

  const [open, setOpen] = useState(false);

  useEffect(() => {
    void select(
      Revision,
      "SELECT content, content_text FROM local_revisions WHERE note_id = $1 AND kind = 'conflict' ORDER BY created_at DESC LIMIT 1",
      [noteId],
    ).then(([row]) => setOther(row ?? null));
  }, [noteId]);

  async function takeOther() {
    if (!other) {
      return;
    }

    // The replaced body goes into the note's version history.
    await keepVersion(noteId, other.content, true);

    await updateNote(noteId, {
      content: other.content,
      content_text: other.content_text,
      title: titleFromText(other.content_text),
    });

    await clearConflict(noteId);
  }

  const link = "inline-flex items-center gap-1 underline hover:no-underline";

  return (
    <div className="shrink-0 space-y-1 bg-black/10 px-3 py-1.5 text-sm">
      <p>{t("conflict.banner")}</p>

      <div className="flex flex-wrap gap-x-3">
        {other && (
          <button type="button" className={link} aria-expanded={open} onClick={() => setOpen(!open)}>
            <Icon name="eye" />

            {t("conflict.show")}
          </button>
        )}

        {other && open && (
          <button type="button" className={link} onClick={() => void takeOther()}>
            <Icon name="check" />

            {t("conflict.use")}
          </button>
        )}

        <button type="button" className={link} onClick={() => void clearConflict(noteId)}>
          <Icon name="close" />

          {t("conflict.keep")}
        </button>
      </div>

      {other && open && (
        <p dir="auto" className="max-h-32 overflow-auto whitespace-pre-wrap rounded bg-white/40 px-2 py-1">
          {other.content_text}
        </p>
      )}
    </div>
  );
}
