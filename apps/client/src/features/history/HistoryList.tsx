import { useEffect, useState } from "react";
import { onChange } from "../../lib/events";
import { previewLines, titleFromText, updateNote } from "../notes/notes";
import { useSettings, useT } from "../settings/settings";
import { keepVersion, listVersions, type Version } from "./history";
import { Icon } from "../../lib/Icon";

/** In the note menu: earlier versions of the body, newest first, each with Restore. */
export function HistoryList({ noteId, onRestored }: { noteId: string; onRestored: () => void }) {
  const t = useT();

  const lang = useSettings((s) => s.prefs.language);

  const [open, setOpen] = useState(false);

  const [versions, setVersions] = useState<Version[]>([]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const load = () => void listVersions(noteId).then(setVersions);

    load();

    const unlisten = onChange((c) => c.type === "note" && load());

    return () => void unlisten.then((f) => f());
  }, [noteId, open]);

  async function restore(v: Version) {
    // The current body becomes a version too, so a restore can be undone.
    await keepVersion(noteId, v.content, true);

    await updateNote(noteId, {
      content: v.content,
      content_text: v.content_text,
      title: titleFromText(v.content_text),
    });

    onRestored();
  }

  const date = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="space-y-1">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="inline-flex items-center gap-1 rounded bg-black/10 px-2 py-0.5 hover:bg-black/20"
      >
        <Icon name="history" />

        {t("history.title")}
      </button>

      {open && versions.length === 0 && <p className="opacity-70">{t("history.empty")}</p>}

      {open && versions.length > 0 && (
        <ul className="space-y-1">
          {versions.map((v) => (
            <li key={v.id} className="rounded bg-white/40 px-2 py-1">
              <div className="flex items-center gap-2">
                <span className="flex-1 font-semibold">{date.format(v.created_at)}</span>

                <button
                  type="button"
                  onClick={() => void restore(v)}
                  className="inline-flex items-center gap-1 rounded bg-black/10 px-2 py-0.5 hover:bg-black/20"
                >
                  <Icon name="restore" />

                  {t("history.restore")}
                </button>
              </div>

              {[titleFromText(v.content_text), ...previewLines(v.content_text).slice(0, 2)].map((line, i) => (
                <span key={i} dir="auto" className="block truncate opacity-80">
                  {line}
                </span>
              ))}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
