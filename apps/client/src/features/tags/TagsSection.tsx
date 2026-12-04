import { useEffect, useState } from "react";
import { ConfirmButton } from "../../lib/ConfirmButton";
import { Icon } from "../../lib/Icon";
import { onChange } from "../../lib/events";
import { useT } from "../settings/settings";
import { deleteTag, listTags, renameTag, type Tag } from "./tags";

/** Settings: rename or delete tags (they're added from a note's menu). */
export function TagsSection() {
  const t = useT();

  const [tags, setTags] = useState<Tag[]>([]);

  useEffect(() => {
    const load = () => void listTags().then(setTags);

    load();

    const unlisten = onChange((c) => c.type === "tag" && load());

    return () => void unlisten.then((f) => f());
  }, []);

  return (
    <section className="space-y-3">
      <h2 className="font-semibold">{t("settings.tags")}</h2>

      {tags.length === 0 && <p className="text-gray-600">{t("settings.noTags")}</p>}

      <ul className="space-y-1">
        {tags.map((tag) => (
          <li key={tag.id} className="flex items-center gap-2">
            {/* key: a rename synced from elsewhere resets the box */}
            <input
              key={tag.name}
              dir="auto"
              defaultValue={tag.name}
              aria-label={t("manager.rename")}
              onBlur={(e) => {
                const name = e.target.value.trim();

                if (name && name !== tag.name) {
                  void renameTag(tag.id, name);
                }
              }}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              className="min-w-0 flex-1 rounded border border-gray-300 bg-white px-2 py-1"
            />

            <ConfirmButton
              className="rounded p-1.5 hover:bg-gray-200"
              label={t("settings.deleteTag")}
              title={t("confirm.deleteTag.title", { name: tag.name })}
              message={t("confirm.deleteTag.message")}
              action={t("confirm.delete")}
              onConfirm={() => void deleteTag(tag.id)}
            >
              <Icon name="trash" className="size-4" />
            </ConfirmButton>
          </li>
        ))}
      </ul>
    </section>
  );
}
