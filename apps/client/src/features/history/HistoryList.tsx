import { useEffect, useState } from "react";
import { onChange } from "../../lib/events";
import { previewLines, updateNote } from "../notes/notes";
import { useSettings, useT } from "../settings/settings";
import { DiffView } from "./DiffView";
import { keepVersion, listVersions, type Version } from "./history";
import { Icon } from "../../lib/Icon";

/** In the note menu: earlier versions of the body, newest first, each with What changed and Restore. */
export function HistoryList(props: { noteId: string; currentText: string; onRestored: () => void }) {
  const { noteId, currentText, onRestored } = props;

  const t = useT();

  const lang = useSettings((s) => s.prefs.language);

  const [open, setOpen] = useState(false);

  // The version whose changes are shown.
  const [compared, setCompared] = useState<string | null>(null);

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

    await updateNote(noteId, { content: v.content, content_text: v.content_text });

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
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex-1 font-semibold">{date.format(v.created_at)}</span>

                <button
                  type="button"
                  aria-expanded={compared === v.id}
                  onClick={() => setCompared(compared === v.id ? null : v.id)}
                  className="rounded bg-black/10 px-2 py-0.5 hover:bg-black/20"
                >
                  {t("history.changes")}
                </button>

                <button
                  type="button"
                  onClick={() => void restore(v)}
                  className="inline-flex items-center gap-1 rounded bg-black/10 px-2 py-0.5 hover:bg-black/20"
                >
                  <Icon name="restore" />

                  {t("history.restore")}
                </button>
              </div>

              {compared === v.id ? (
                <DiffView before={v.content_text} after={currentText} hint={t("history.changesHint")} />
              ) : (
                previewLines(v.content_text)
                  .slice(0, 3)
                  .map((line, i) => (
                    <span key={i} dir="auto" className="block truncate opacity-80">
                      {line}
                    </span>
                  ))
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
