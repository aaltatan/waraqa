import { useEffect, useState } from "react";
import { z } from "zod";
import { execute, select } from "../../db";
import { notifyChange } from "../../lib/events";
import { hlcNodeOf, hlcTime } from "../../lib/hlc";
import { DiffView } from "../history/DiffView";
import { keepVersion } from "../history/history";
import { updateNote } from "../notes/notes";
import { useSettings, useT } from "../settings/settings";
import { Icon } from "../../lib/Icon";
import { deviceNames } from "./store";

const Revision = z.object({ content: z.string(), content_text: z.string(), hlc: z.string() });

/** Either choice settles the conflict: the copies kept aside go (version history keeps its own). */
async function clearConflict(noteId: string) {
  await execute("DELETE FROM local_revisions WHERE note_id = $1 AND kind = 'conflict'", [noteId]);

  await execute("UPDATE notes SET has_conflict = 0 WHERE id = $1", [noteId]);

  await notifyChange({ type: "note", id: noteId });
}

/** Shown on a note whose body was edited on two devices at once; the other body is in local_revisions. */
export function ConflictBanner({ noteId, currentText }: { noteId: string; currentText: string }) {
  const t = useT();

  const lang = useSettings((s) => s.prefs.language);

  const [other, setOther] = useState<z.infer<typeof Revision> | null>(null);

  const [names, setNames] = useState<Record<string, string>>({});

  const [open, setOpen] = useState(false);

  useEffect(() => {
    void select(
      Revision,
      "SELECT content, content_text, hlc FROM local_revisions WHERE note_id = $1 AND kind = 'conflict' ORDER BY created_at DESC LIMIT 1",
      [noteId],
    ).then(([row]) => setOther(row ?? null));

    void deviceNames().then(setNames);
  }, [noteId]);

  async function takeOther() {
    if (!other) {
      return;
    }

    // The replaced body goes into the note's version history.
    await keepVersion(noteId, other.content, true);

    await updateNote(noteId, { content: other.content, content_text: other.content_text });

    await clearConflict(noteId);
  }

  // A copy typed on this device has no stamp; one from another device says where and when it was written.
  const from = other?.hlc
    ? {
        device: names[hlcNodeOf(other.hlc)] ?? t("conflict.anotherDevice"),
        time: new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" }).format(hlcTime(other.hlc)),
      }
    : null;

  const link = "inline-flex items-center gap-1 underline hover:no-underline";

  return (
    <div className="shrink-0 space-y-1 bg-black/10 px-3 py-1.5 text-sm">
      <p>{from ? t("conflict.bannerFrom", from) : t("conflict.banner")}</p>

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
        <DiffView before={currentText} after={other.content_text} hint={t("conflict.changesHint")} />
      )}
    </div>
  );
}
