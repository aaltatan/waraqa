import { useEffect, useState } from "react";
import { onChange } from "../../lib/events";
import { useT } from "../settings/settings";
import { ensureTag, listNoteTags, listTags, setNoteTag, type Tag } from "./tags";

/** Tag names of one note, as small chips on a card. */
export function TagChips({ ids, tags }: { ids: string[] | undefined; tags: Tag[] }) {
  const names = tags.filter((tag) => ids?.includes(tag.id));

  if (names.length === 0) {
    return null;
  }

  return (
    <span className="flex flex-wrap gap-1">
      {names.map((tag) => (
        <span key={tag.id} dir="auto" className="max-w-24 truncate rounded bg-black/10 px-1 text-[0.7rem]">
          {tag.name}
        </span>
      ))}
    </span>
  );
}

/** In the note menu: every tag as a toggle, plus a box to add a new one. */
export function TagEditor({ noteId }: { noteId: string }) {
  const t = useT();

  const [tags, setTags] = useState<Tag[]>([]);

  const [mine, setMine] = useState<string[]>([]);

  const [name, setName] = useState("");

  useEffect(() => {
    const load = () =>
      void Promise.all([listTags(), listNoteTags()]).then(([all, byNote]) => {
        setTags(all);

        setMine(byNote.get(noteId) ?? []);
      });

    load();

    const unlisten = onChange((c) => (c.type === "tag" || c.type === "note") && load());

    return () => void unlisten.then((f) => f());
  }, [noteId]);

  return (
    <div className="space-y-0.5">
      <div className="opacity-70">{t("note.tags")}</div>

      <div className="flex flex-wrap items-center gap-1">
        {tags.map((tag) => (
          <button
            key={tag.id}
            type="button"
            dir="auto"
            aria-pressed={mine.includes(tag.id)}
            onClick={() => void setNoteTag(noteId, tag.id, !mine.includes(tag.id))}
            className="rounded px-1.5 py-0.5 hover:bg-black/10 aria-pressed:bg-black/20 aria-pressed:font-semibold"
          >
            {tag.name}
          </button>
        ))}

        <form
          onSubmit={(e) => {
            e.preventDefault();

            const trimmed = name.trim();

            if (trimmed) {
              void ensureTag(trimmed).then((id) => setNoteTag(noteId, id, true));
            }

            setName("");
          }}
        >
          <input
            dir="auto"
            enterKeyHint="done"
            value={name}
            placeholder={t("note.addTag")}
            aria-label={t("note.addTag")}
            onChange={(e) => setName(e.target.value)}
            className="w-28 rounded bg-white/60 px-1 py-0.5 text-black"
          />
        </form>
      </div>
    </div>
  );
}
