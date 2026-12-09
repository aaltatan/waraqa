import { useState } from "react";
import { Icon } from "../../lib/Icon";
import { useSettings, useT } from "../settings/settings";
import {
  completeReminder,
  dueAt,
  minutesToTomorrowMorning,
  removeReminder,
  saveReminder,
  snoozeReminder,
  type Reminder,
} from "./reminders";
import { formatRule, FREQS, parseRule, type Freq } from "./rrule";

/** Value for <input type="datetime-local">, in local time. */
function toLocalInput(ms: number): string {
  const d = new Date(ms);

  const p = (n: number) => String(n).padStart(2, "0");

  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function nextFullHour(): number {
  const d = new Date();

  d.setHours(d.getHours() + 1, 0, 0, 0);

  return d.getTime();
}

export function ReminderEditor({ noteId, reminder }: { noteId: string; reminder: Reminder | null }) {
  const t = useT();

  const lang = useSettings((s) => s.prefs.language);

  const rule = parseRule(reminder?.rrule ?? null);

  const [when, setWhen] = useState(() => toLocalInput(reminder ? reminder.fire_at : nextFullHour()));

  const [freq, setFreq] = useState<Freq | "">(rule?.freq ?? "");

  const [every, setEvery] = useState(rule?.interval ?? 1);

  function save() {
    // datetime-local values without a zone are parsed as local time.
    const at = new Date(when).getTime();

    if (Number.isNaN(at)) {
      return;
    }

    void saveReminder(noteId, at, freq ? formatRule({ freq, interval: every }) : null);
  }

  const field = "rounded bg-white/60 px-1 py-0.5 text-black";

  return (
    <fieldset className="space-y-1">
      <legend className="font-semibold">{t("reminder.title")}</legend>

      {reminder && (
        <p>
          {t("reminder.next", {
            when: new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" }).format(dueAt(reminder)),
          })}
        </p>
      )}

      <label className="block space-y-0.5">
        <span className="block opacity-70">{t("reminder.when")}</span>

        <input
          type="datetime-local"
          value={when}
          onChange={(e) => setWhen(e.target.value)}
          className={`${field} w-full`}
        />
      </label>

      <label className="flex flex-wrap items-center gap-1">
        <span className="opacity-70">{t("reminder.repeat")}</span>

        <select value={freq} onChange={(e) => setFreq(e.target.value as Freq | "")} className={field}>
          <option value="">{t("reminder.never")}</option>

          {FREQS.map((f) => (
            <option key={f} value={f}>
              {t(`reminder.${f.toLowerCase() as Lowercase<Freq>}`)}
            </option>
          ))}
        </select>

        {freq && (
          <>
            <span>{t("reminder.every")}</span>

            <input
              type="number"
              min={1}
              value={every}
              onChange={(e) => setEvery(Math.max(1, Number(e.target.value) || 1))}
              className={`${field} w-12`}
            />
          </>
        )}
      </label>

      <div className="flex gap-1">
        <button
          type="button"
          onClick={save}
          className="inline-flex items-center gap-1 rounded bg-black/15 px-2 py-0.5 hover:bg-black/25"
        >
          <Icon name="check" />

          {t("reminder.save")}
        </button>

        {reminder && (
          <button
            type="button"
            onClick={() => void removeReminder(reminder)}
            className="inline-flex items-center gap-1 rounded px-2 py-0.5 hover:bg-black/10"
          >
            <Icon name="close" />

            {t("reminder.remove")}
          </button>
        )}
      </div>
    </fieldset>
  );
}

/** Shown at the top of a note while its reminder is due. */
export function ReminderBanner({ reminder }: { reminder: Reminder }) {
  const t = useT();

  return (
    <div role="alert" className="flex shrink-0 items-center gap-1 bg-black/15 px-2 py-1 text-xs">
      <Icon name="bell" />

      <span className="flex-1 font-semibold">{t("reminder.due")}</span>

      <select
        value=""
        aria-label={t("reminder.snooze")}
        onChange={(e) => {
          const minutes = e.target.value === "tomorrow" ? minutesToTomorrowMorning(new Date()) : Number(e.target.value);

          void snoozeReminder(reminder, minutes);
        }}
        className="rounded bg-transparent px-1 hover:bg-black/15"
      >
        <option value="" disabled>
          {t("reminder.snooze")}
        </option>

        {[5, 10, 30].map((n) => (
          <option key={n} value={n}>
            {t("reminder.minutes", { count: n })}
          </option>
        ))}

        <option value={60}>{t("reminder.hour")}</option>

        <option value="tomorrow">{t("reminder.tomorrow")}</option>
      </select>

      <button
        type="button"
        onClick={() => void completeReminder(reminder)}
        className="inline-flex items-center gap-1 rounded bg-black/15 px-1 hover:bg-black/25"
      >
        <Icon name="check" />

        {t("reminder.dismiss")}
      </button>
    </div>
  );
}
