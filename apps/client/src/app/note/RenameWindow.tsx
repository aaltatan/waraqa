import { useEffect, useState } from "react";
import { emit } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { RENAME } from "../../features/desktop/desktop";
import { getNote } from "../../features/notes/notes";
import { useT } from "../../features/settings/settings";

/**
 * Rename (F2) on Windows: a small window of its own in the middle of the screen (windows.rs
 * open_rename). The note window saves the title, so Ctrl+Z there still undoes it.
 */
export default function RenameWindow({ id }: { id: string }) {
  const t = useT();

  // null until the note's current title has loaded.
  const [title, setTitle] = useState<string | null>(null);

  const close = () => void getCurrentWindow().close();

  useEffect(() => {
    void getNote(id).then((note) => setTitle(note?.title ?? ""));
  }, [id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();

    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (title === null) {
    return <div className="h-full bg-white" />;
  }

  return (
    <form
      className="flex h-full flex-col bg-white text-start text-gray-900"
      onSubmit={(e) => {
        e.preventDefault();

        void emit(RENAME, { id, title: title.trim() }).then(close);
      }}
    >
      <div className="flex-1 space-y-2 p-3">
        <label htmlFor="rename-input" className="block text-sm font-semibold">
          {t("note.renameTitle")}
        </label>

        <input
          id="rename-input"
          autoFocus
          dir="auto"
          maxLength={120}
          value={title}
          placeholder={t("note.untitled")}
          onChange={(e) => setTitle(e.target.value)}
          onFocus={(e) => e.target.select()}
          className="w-full rounded border border-gray-300 bg-white px-2 py-1 text-sm"
        />
      </div>

      <div className="flex justify-end gap-2 bg-gray-50 px-3 py-2">
        <button type="button" className="rounded px-3 py-1 text-sm hover:bg-gray-200" onClick={close}>
          {t("confirm.cancel")}
        </button>

        <button type="submit" className="rounded bg-accent px-3 py-1 text-sm font-medium text-on-accent hover:bg-accent/85">
          {t("note.renameSave")}
        </button>
      </div>
    </form>
  );
}
