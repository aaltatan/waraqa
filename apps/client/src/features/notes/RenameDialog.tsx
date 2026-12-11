import { useEffect, useRef, useState } from "react";
import { useT } from "../settings/settings";
import type { Note } from "./notes";
import { changeNote } from "./undo";

/** A modal to set the note's title. Enter saves; Esc, Cancel or a click outside closes it. */
export function RenameDialog({ note, onClose }: { note: Note; onClose: () => void }) {
  const t = useT();

  const dialog = useRef<HTMLDialogElement>(null);

  const [title, setTitle] = useState(note.title);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const close = () => dialog.current?.close();

  return (
    <dialog
      ref={dialog}
      aria-labelledby="rename-title"
      className="m-auto w-[min(22rem,calc(100vw-1rem))] rounded-lg bg-white p-0 text-start text-gray-900 shadow-xl backdrop:bg-black/40"
      onClick={(e) => e.target === e.currentTarget && close()}
      onClose={onClose}
    >
      {/* method="dialog": submitting closes the dialog. */}
      <form method="dialog" onSubmit={() => void changeNote(note, { title: title.trim() })}>
        <div className="space-y-2 p-3">
          <h2 id="rename-title" className="text-sm font-semibold">
            {t("note.renameTitle")}
          </h2>

          <input
            autoFocus
            dir="auto"
            maxLength={120}
            value={title}
            placeholder={t("note.untitled")}
            onChange={(e) => setTitle(e.target.value)}
            onFocus={(e) => e.target.select()}
            className="w-full rounded border border-gray-300 px-2 py-1 text-sm"
          />
        </div>

        <div className="flex justify-end gap-2 bg-gray-50 px-3 py-2">
          <button type="button" className="rounded px-3 py-1 text-sm hover:bg-gray-200" onClick={close}>
            {t("confirm.cancel")}
          </button>

          <button
            type="submit"
            className="rounded bg-accent px-3 py-1 text-sm font-medium text-on-accent hover:bg-accent/85"
          >
            {t("note.renameSave")}
          </button>
        </div>
      </form>
    </dialog>
  );
}
