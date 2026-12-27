import { useState, type FormEvent } from "react";
import { Icon } from "../../lib/Icon";
import { savePrefs, useSettings, useT } from "./settings";

/** Settings: the characters that wrap selected text when typed (editor/wrapSelection.ts). */
export function WrapSection() {
  const t = useT();

  const { wrapSelection, wrapPairs } = useSettings((s) => s.prefs);

  const [draft, setDraft] = useState("");

  function add(e: FormEvent) {
    e.preventDefault();

    // One character goes on both sides.
    const [open, close = open] = draft.replace(/\s/g, "");

    if (!open || !close) {
      return;
    }

    // Each opening character has one pair, so a new one takes the old one's place.
    void savePrefs({ wrapPairs: [...wrapPairs.filter((p) => !p.startsWith(open)), open + close] });

    setDraft("");
  }

  return (
    <section className="space-y-3">
      <h2 className="font-semibold">{t("settings.writing")}</h2>

      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={wrapSelection}
          onChange={(e) => void savePrefs({ wrapSelection: e.target.checked })}
        />

        {t("settings.wrap")}
      </label>

      {wrapSelection && (
        <>
          <p className="text-sm text-gray-500">{t("settings.wrapHint")}</p>

          <ul className="flex flex-wrap gap-2">
            {wrapPairs.map((pair) => (
              <li key={pair} className="flex items-center gap-1 rounded border border-gray-300 bg-white ps-2">
                <span dir="ltr" className="font-mono">
                  {[...pair].join(" ")}
                </span>

                <button
                  type="button"
                  title={t("settings.wrapRemove", { pair })}
                  aria-label={t("settings.wrapRemove", { pair })}
                  onClick={() => void savePrefs({ wrapPairs: wrapPairs.filter((p) => p !== pair) })}
                  className="rounded p-1.5 hover:bg-gray-200"
                >
                  <Icon name="close" className="size-3" />
                </button>
              </li>
            ))}
          </ul>

          <form onSubmit={add} className="flex items-center gap-2">
            <input
              dir="ltr"
              maxLength={2}
              value={draft}
              placeholder="« »"
              aria-label={t("settings.wrapNew")}
              onChange={(e) => setDraft(e.target.value)}
              className="w-20 rounded border border-gray-300 bg-white px-2 py-1 text-center font-mono"
            />

            <button type="submit" disabled={!draft.trim()} className="rounded border border-gray-300 px-3 py-1 hover:bg-gray-200 disabled:opacity-50">
              {t("settings.wrapAdd")}
            </button>
          </form>
        </>
      )}
    </section>
  );
}
