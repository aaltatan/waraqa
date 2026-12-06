import { useEffect, useState, type ReactNode } from "react";
import type { Editor, JSONContent } from "@tiptap/react";
import { listGroups, type Group } from "../../features/groups/groups";
import { colorHex, FONT_SIZES, FONTS, PALETTE_NAMES, readableTextColor } from "../../features/notes/colors";
import { duplicateNote, updateNote, type Note, type NotePatch } from "../../features/notes/notes";
import { exportNote } from "../../features/notes/markdown";
import { sinkChecked, taskProgress, uncheckAll, type DocNode } from "../../features/notes/checklist";
import { saveAsTemplate } from "../../features/notes/templates";
import { isMobile } from "../../lib/platform";
import { HistoryList } from "../../features/history/HistoryList";
import { ReminderEditor } from "../../features/reminders/ReminderEditor";
import type { Reminder } from "../../features/reminders/reminders";
import { TagEditor } from "../../features/tags/TagEditor";
import { useSettings, useT } from "../../features/settings/settings";
import { onChange } from "../../lib/events";
import { Icon, type IconName } from "../../lib/Icon";

type Props = {
  note: Note;
  editor: Editor;
  /** Desktop only: opacity is per window. */
  opacity?: number;
  onOpacity?: (value: number) => void;
  /** The note's open reminder; left out to hide the reminder editor. */
  reminder?: Reminder | null;
  onBack: () => void;
  onTrash: () => void;
  /** Archives the note, or takes it out of the archive. */
  onArchive: () => void;
  /** Desktop: open the copy made by Duplicate. */
  onDuplicated?: (id: string) => void;
};

function Row({ label, icon, children }: { label: string; icon: IconName; children: ReactNode }) {
  return (
    <div className="space-y-0.5">
      <div className="flex items-center gap-1 opacity-70">
        <Icon name={icon} className="size-3" />

        {label}
      </div>

      <div className="flex flex-wrap items-center gap-1">{children}</div>
    </div>
  );
}

/** Per-note options, shown in place of the editor. */
export function NoteMenu(props: Props) {
  const { note, editor, opacity, onOpacity, reminder, onBack, onTrash, onArchive, onDuplicated } = props;

  const t = useT();

  const dark = useSettings((s) => s.dark);

  const hasTasks = taskProgress(note.content) !== null;

  /** Rewrites the body through the editor, so it saves (and can be undone) like typing. */
  const rewrite = (change: (doc: DocNode) => DocNode) => {
    editor.commands.setContent(change(editor.getJSON() as DocNode) as JSONContent);

    onBack();
  };

  const [groups, setGroups] = useState<Group[]>([]);

  // Feedback for the buttons that don't leave the menu.
  const [done, setDone] = useState<"duplicated" | "templateSaved" | "exported" | null>(null);

  const [error, setError] = useState<string | null>(null);

  const exportAs = (kind: "md" | "txt") =>
    void exportNote(note, kind).then(
      (saved) => saved && setDone("exported"),
      (e: unknown) => setError(String(e)),
    );

  useEffect(() => {
    const load = () => void listGroups().then(setGroups);

    load();

    const unlisten = onChange((c) => c.type === "group" && load());

    return () => void unlisten.then((f) => f());
  }, []);

  const set = (patch: NotePatch) => void updateNote(note.id, patch);

  const field = "min-w-0 max-w-full rounded bg-white/60 px-1 py-0.5 text-black";

  const action = "inline-flex items-center gap-1 rounded bg-black/10 px-2 py-0.5 hover:bg-black/20";

  const swatch = "size-5 rounded-full border border-black/25 aria-pressed:ring-2 aria-pressed:ring-black/60";

  return (
    <div className="flex-1 space-y-2 overflow-x-hidden overflow-y-auto px-3 py-2 text-xs">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1 rounded bg-black/15 px-2 py-0.5 font-semibold hover:bg-black/25"
      >
        <Icon name="back" />

        {t("note.back")}
      </button>

      <Row label={t("note.color")} icon="color">
        {PALETTE_NAMES.map((name) => (
          <button
            key={name}
            type="button"
            title={t(`color.${name}`)}
            aria-label={t(`color.${name}`)}
            aria-pressed={note.color === name}
            onClick={() => set({ color: name })}
            className={swatch}
            style={{ backgroundColor: colorHex(name, dark) }}
          />
        ))}

        <label
          title={t("note.customColor")}
          className={`relative overflow-hidden ${swatch}`}
          style={{ background: "conic-gradient(red, yellow, lime, aqua, blue, magenta, red)" }}
        >
          <input
            type="color"
            aria-label={t("note.customColor")}
            value={colorHex(note.color)}
            onChange={(e) => set({ color: e.target.value })}
            className="absolute inset-0 cursor-pointer opacity-0"
          />
        </label>
      </Row>

      <Row label={t("note.textColor")} icon="color">
        <button
          type="button"
          aria-pressed={note.text_color === null}
          onClick={() => set({ text_color: null })}
          className="rounded px-1.5 py-0.5 hover:bg-black/10 aria-pressed:bg-black/15"
        >
          {t("note.auto")}
        </button>

        <input
          type="color"
          aria-label={t("note.textColor")}
          value={note.text_color ?? readableTextColor(colorHex(note.color, dark))}
          onChange={(e) => set({ text_color: e.target.value })}
          className="h-5 w-8 cursor-pointer"
        />
      </Row>

      <Row label={t("note.font")} icon="font">
        <select value={note.font_family} onChange={(e) => set({ font_family: e.target.value })} className={field}>
          {FONTS.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>

        <select
          aria-label={t("note.fontSize")}
          value={note.font_size}
          onChange={(e) => set({ font_size: Number(e.target.value) })}
          className={field}
        >
          {FONT_SIZES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </Row>

      {onOpacity && (
        <Row label={t("note.opacity")} icon="eye">
          <input
            type="range"
            min={0.2}
            max={1}
            step={0.05}
            value={opacity ?? 1}
            onChange={(e) => onOpacity(Number(e.target.value))}
            aria-label={t("note.opacity")}
            className="min-w-0 flex-1"
          />
        </Row>
      )}

      <Row label={t("note.group")} icon="folder">
        <select
          value={note.group_id ?? ""}
          onChange={(e) => set({ group_id: e.target.value || null })}
          className={field}
        >
          <option value="">{t("note.noGroup")}</option>

          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </Row>

      <TagEditor noteId={note.id} />

      {/* key: start the form over when the saved reminder changes */}
      {reminder !== undefined && (
        <ReminderEditor key={reminder?.updated_at ?? "new"} noteId={note.id} reminder={reminder} />
      )}

      <div className="flex flex-wrap gap-1 pt-1">
        <button
          type="button"
          onClick={() => {
            editor.chain().focus().selectAll().toggleTaskList().run();

            onBack();
          }}
          className={action}
        >
          <Icon name="checklist" />

          {t("note.toChecklist")}
        </button>

        {hasTasks && (
          <>
            <button type="button" onClick={() => rewrite(uncheckAll)} className={action}>
              <Icon name="checklist" />

              {t("note.uncheckAll")}
            </button>

            <button type="button" onClick={() => rewrite(sinkChecked)} className={action}>
              <Icon name="checklist" />

              {t("note.sinkChecked")}
            </button>
          </>
        )}

        <button
          type="button"
          aria-pressed={note.pinned === 1}
          onClick={() => set({ pinned: note.pinned === 1 ? 0 : 1 })}
          className={action}
        >
          <Icon name="pin" />

          {note.pinned === 1 ? t("note.unpin") : t("note.pin")}
        </button>

        <button type="button" onClick={onArchive} className={action}>
          <Icon name={note.archived_at === null ? "archive" : "restore"} />

          {note.archived_at === null ? t("note.archive") : t("note.unarchive")}
        </button>

        <button
          type="button"
          onClick={() =>
            void duplicateNote(note).then((id) => {
              setDone("duplicated");

              onDuplicated?.(id);
            })
          }
          className={action}
        >
          <Icon name="copy" />

          {t("note.duplicate")}
        </button>

        <button
          type="button"
          onClick={() =>
            void saveAsTemplate(note, note.title || t("note.untitled")).then(() => setDone("templateSaved"))
          }
          className={action}
        >
          <Icon name="template" />

          {t("template.save")}
        </button>

        <button
          type="button"
          onClick={() => exportAs("md")}
          className={action}
        >
          <Icon name="download" />

          {t("note.exportMarkdown")}
        </button>

        <button
          type="button"
          onClick={() => exportAs("txt")}
          className={action}
        >
          <Icon name="download" />

          {t("note.exportText")}
        </button>

        {/* Android's WebView can't print. */}
        {!isMobile && (
          <button
            type="button"
            onClick={() => {
              onBack();

              // After the menu closes, so the page shows the note.
              setTimeout(() => window.print(), 50);
            }}
            className={action}
          >
            <Icon name="print" />

            {t("note.print")}
          </button>
        )}

        <button type="button" onClick={onTrash} className={action}>
          <Icon name="trash" />

          {t("note.trash")}
        </button>
      </div>

      {done && (
        <p role="status">
          {t(done === "duplicated" ? "note.duplicated" : done === "exported" ? "note.exported" : "template.saved")}
        </p>
      )}

      {error && <p role="alert">{error}</p>}

      <HistoryList noteId={note.id} onRestored={onBack} />
    </div>
  );
}
