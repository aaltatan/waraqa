import { ConfirmButton } from "../../lib/ConfirmButton";
import { useSettings, useT, type Template } from "../settings/settings";
import { deleteTemplate } from "./templates";

/** "New from template…" menu; hidden while there are no templates. */
export function TemplatePicker({ className, onPick }: { className: string; onPick: (template: Template) => void }) {
  const t = useT();

  const templates = useSettings((s) => s.prefs.templates);

  if (templates.length === 0) {
    return null;
  }

  return (
    <select
      value=""
      aria-label={t("template.new")}
      className={className}
      onChange={(e) => {
        const template = templates.find((x) => x.id === e.target.value);

        if (template) {
          onPick(template);
        }
      }}
    >
      <option value="" disabled>
        {t("template.new")}
      </option>

      {templates.map((x) => (
        <option key={x.id} value={x.id} dir="auto">
          {x.name}
        </option>
      ))}
    </select>
  );
}

/** Settings: the saved templates, each with Delete (they're made from a note's menu). */
export function TemplatesSection() {
  const t = useT();

  const templates = useSettings((s) => s.prefs.templates);

  return (
    <section className="space-y-3">
      <h2 className="font-semibold">{t("template.title")}</h2>

      {templates.length === 0 && <p className="text-gray-600">{t("template.none")}</p>}

      <ul className="space-y-1">
        {templates.map((x) => (
          <li key={x.id} className="flex items-center gap-2">
            <span dir="auto" className="min-w-0 flex-1 truncate">
              {x.name}
            </span>

            <ConfirmButton
              className="rounded px-2 py-1 hover:bg-gray-200"
              confirmLabel={t("manager.confirm")}
              onConfirm={() => void deleteTemplate(x.id)}
            >
              {t("template.delete")}
            </ConfirmButton>
          </li>
        ))}
      </ul>
    </section>
  );
}
