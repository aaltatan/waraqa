import { useEffect, useState } from "react";
import { Empty } from "../../lib/Empty";
import { onChange } from "../../lib/events";
import { Icon } from "../../lib/Icon";
import { colorHex, readableTextColor } from "../notes/colors";
import { previewLines, type Note } from "../notes/notes";
import { useCardMenu, type CardActions } from "../notes/useCardMenu";
import { useSettings, useT } from "../settings/settings";
import { BUCKETS, bucketOf, dueAt, listPending } from "./reminders";

/** Every open reminder by due date, under Overdue / Today / Tomorrow / Later (Notes Manager and phone). */
export function RemindersList({ notes, actions }: { notes: Note[]; actions: CardActions }) {
  const t = useT();

  const lang = useSettings((s) => s.prefs.language);

  const dark = useSettings((s) => s.dark);

  const palette = useSettings((s) => s.prefs.palette);

  const [pending, setPending] = useState<Awaited<ReturnType<typeof listPending>> | null>(null);

  const [now, setNow] = useState(() => new Date());

  const menu = useCardMenu("notes", actions);

  useEffect(() => {
    const load = () =>
      void listPending().then((rows) => {
        setPending(rows.sort((a, b) => dueAt(a) - dueAt(b)));

        setNow(new Date());
      });

    load();

    // Moves reminders to Overdue (and Tomorrow to Today) while the list stays open.
    const timer = setInterval(() => setNow(new Date()), 60_000);

    const unlisten = onChange((c) => (c.type === "reminder" || c.type === "note") && load());

    return () => {
      clearInterval(timer);

      void unlisten.then((f) => f());
    };
  }, []);

  if (pending === null) {
    return null;
  }

  const rows = pending.flatMap((reminder) => {
    const note = notes.find((n) => n.id === reminder.note_id);

    // An archived note's menu and window differ; it's reached from the Archive.
    return note && note.archived_at === null ? [{ reminder, note, bucket: bucketOf(dueAt(reminder), now) }] : [];
  });

  if (rows.length === 0) {
    return <Empty icon="bell" text={t("reminders.empty")} />;
  }

  const date = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="space-y-5">
      {BUCKETS.map((bucket) => {
        const items = rows.filter((r) => r.bucket === bucket);

        return (
          items.length > 0 && (
            <section key={bucket}>
              <h2 className={`mb-1.5 font-semibold ${bucket === "overdue" ? "text-red-700" : "text-gray-600"}`}>
                {t(`reminders.${bucket}`)}
              </h2>

              <ul className="space-y-1.5">
                {items.map(({ reminder, note }) => {
                  const background = colorHex(note.color, dark, palette);

                  return (
                    <li
                      key={reminder.id}
                      onContextMenu={(e) => menu.open(e, note)}
                      className="overflow-hidden rounded-md shadow-sm ring-1 ring-black/10"
                      style={{ backgroundColor: background, color: note.text_color ?? readableTextColor(background) }}
                    >
                      <button
                        type="button"
                        onClick={() => actions.open(note.id)}
                        className="flex min-h-11 w-full items-center gap-3 px-3 py-1.5 text-start hover:bg-black/5 active:bg-black/5"
                      >
                        <span className="min-w-0 flex-1">
                          <span dir="auto" className="block truncate font-semibold">
                            {note.title || t("note.untitled")}
                          </span>

                          <span dir="auto" className="block truncate text-xs opacity-80">
                            {previewLines(note.content_text)[0] ?? ""}
                          </span>
                        </span>

                        {reminder.rrule && (
                          <span title={t("reminders.repeats")} role="img" aria-label={t("reminders.repeats")}>
                            <Icon name="sync" />
                          </span>
                        )}

                        <span className="shrink-0 text-xs">{date.format(dueAt(reminder))}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )
        );
      })}

      {menu.element}
    </div>
  );
}
