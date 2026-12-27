import { useEffect, useRef, useState, type FormEvent } from "react";
import { copyText } from "../../editor/copyCode";
import { Icon } from "../../lib/Icon";
import { isMobile } from "../../lib/platform";
import { useSettings, useT } from "../settings/settings";
import { fillFields, findFields } from "./fill";
import { sendNote, shareNote } from "./markdown";

/** Without the invisible direction marks Arabic dates carry, which would break a formula or code. */
const today = (lang: string) =>
  new Intl.DateTimeFormat(lang, { dateStyle: "medium" }).format().replace(/[\u200e\u200f]/g, "");

/**
 * Fill in and copy (ADR 0024): asks for each placeholder in `text` once and copies the result. In its
 * own window on Windows (app/note/FillWindow.tsx), in a dialog on Android. Values are never saved.
 */
export function FillForm({ text, onClose }: { text: string; onClose: () => void }) {
  const t = useT();

  const lang = useSettings((s) => s.prefs.language);

  const [fields] = useState(() => findFields(text, today(lang)));

  const [values, setValues] = useState(() => new Map(fields.map((f) => [f.name, f.initial])));

  const [error, setError] = useState<string | null>(null);

  const final = fillFields(text, values);

  const empty = fields.filter((f) => !values.get(f.name)).length;

  const copy = async (e: FormEvent) => {
    e.preventDefault();

    if (await copyText(final)) {
      onClose();
    } else {
      setError(t("edit.copyFailed"));
    }
  };

  const send = async () => {
    // No title: only the message itself goes out.
    const message = { title: "", content_text: final };

    try {
      if (isMobile) {
        await shareNote(message);
      } else {
        // WhatsApp links cut long texts, so the whole text is on the clipboard too.
        if (!(await copyText(final))) {
          setError(t("edit.copyFailed"));

          return;
        }

        await sendNote(message, "whatsapp");
      }

      onClose();
    } catch (e) {
      setError(String(e));
    }
  };

  // Finger-sized on a phone.
  const button = isMobile ? "min-h-11 rounded px-3 text-sm" : "rounded px-3 py-1 text-sm";

  return (
    <form onSubmit={(e) => void copy(e)} className="flex min-h-0 flex-1 flex-col bg-white text-start text-gray-900">
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {fields.length === 0 && <p className="text-sm">{t("fill.none", { example: "{{client}}" })}</p>}

        {fields.map((field, i) => (
          <label key={field.name} className="block space-y-1 text-sm font-semibold">
            <span dir="auto" className="block">
              {field.name}
            </span>

            <input
              autoFocus={i === 0}
              dir="auto"
              autoComplete="off"
              value={values.get(field.name) ?? ""}
              onChange={(e) => setValues(new Map(values).set(field.name, e.target.value))}
              onFocus={(e) => e.target.select()}
              className={`w-full rounded border border-gray-300 bg-white px-2 text-sm font-normal ${isMobile ? "min-h-11" : "py-1"}`}
            />
          </label>
        ))}

        <div className="space-y-1">
          <h2 className="text-sm font-semibold">{t("fill.preview")}</h2>

          {/* A block per line, so each takes its own direction, as in the note. */}
          <div className="rounded bg-gray-100 p-2 text-sm break-words whitespace-pre-wrap">
            {final.split("\n").map((line, i) => (
              <div key={i} dir="auto" className="min-h-[1lh]">
                {line}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="shrink-0 space-y-2 bg-gray-50 px-3 py-2">
        <p role="status" className="text-xs text-gray-600 empty:hidden">
          {empty > 0 && t("fill.empty", { count: empty })}
        </p>

        {error && (
          <p role="alert" className="text-xs text-red-700">
            {error}
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={`${button} hover:bg-gray-200`} onClick={onClose}>
            {t("confirm.cancel")}
          </button>

          <button
            type="button"
            className={`${button} inline-flex items-center gap-1 hover:bg-gray-200`}
            onClick={() => void send()}
          >
            <Icon name="upload" />

            {t(isMobile ? "note.share" : "note.sendWhatsApp")}
          </button>

          <button
            type="submit"
            // With no fields to fill, Enter still copies.
            autoFocus={fields.length === 0}
            className={`${button} bg-accent font-medium text-on-accent hover:bg-accent/85`}
          >
            {t("edit.copy")}
          </button>
        </div>
      </div>
    </form>
  );
}

/** The form in a modal, for Android (Windows opens it in a window of its own). */
export function FillDialog({ text, onClose }: { text: string; onClose: () => void }) {
  const t = useT();

  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-label={t("fill.title")}
      className="m-auto max-h-[calc(100dvh-1rem)] w-[min(28rem,calc(100vw-1rem))] flex-col overflow-hidden rounded-lg bg-white p-0 text-start text-gray-900 shadow-xl backdrop:bg-black/40 open:flex"
      onClose={onClose}
    >
      <FillForm text={text} onClose={() => dialog.current?.close()} />
    </dialog>
  );
}
