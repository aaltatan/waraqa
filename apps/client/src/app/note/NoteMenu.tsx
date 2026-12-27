import { useEffect, useState, type ReactNode } from "react";
import type { Editor, JSONContent } from "@tiptap/react";
import { listGroups, type Group } from "../../features/groups/groups";
import { duplicateNote, setLocalOnly, type Note, type NotePatch } from "../../features/notes/notes";
import { changeNote, recordNew } from "../../features/notes/undo";
import { exportNote, shareNote } from "../../features/notes/markdown";
import { sinkChecked, taskProgress, uncheckAll, type DocNode } from "../../features/notes/checklist";
import { saveAsTemplate } from "../../features/notes/templates";
import { isMobile } from "../../lib/platform";
import { Backlinks } from "../../features/notes/Backlinks";
import { openPalette } from "../../features/search/Palette";
import { HistoryList } from "../../features/history/HistoryList";
import { RenameDialog } from "../../features/notes/RenameDialog";
import { openRename } from "../../features/desktop/desktop";
import { ReminderEditor } from "../../features/reminders/ReminderEditor";
import type { Reminder } from "../../features/reminders/reminders";
import { TagEditor } from "../../features/tags/TagEditor";
import { useSettings, useT } from "../../features/settings/settings";
import { insertDateTime } from "../../editor/commands";
import { showNoteInfo } from "../../features/notes/info";
import { onChange } from "../../lib/events";
import { Icon, type IconName } from "../../lib/Icon";
import { PAPERS } from "../../features/notes/colors";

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
  /** Opens another note (from Linked from). */
  onOpenNote: (id: string) => void;
  /** Opens Fill in and copy, offered while the note is marked as having placeholders. */
  onFill?: () => void;
  /** Desktop: open the copy made by Duplicate. */
  onDuplicated?: (id: string) => void;
  /** False hides the action buttons (desktop has them in the note's context menu). */
  actions?: boolean;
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
  const { note, editor, opacity, onOpacity, reminder, onBack, onTrash, onArchive, onFill, onDuplicated } = props;

  const t = useT();

  const lang = useSettings((s) => s.prefs.language);

  const [renaming, setRenaming] = useState(false);

  const locked = note.locked === 1;

  const hasTasks = !locked && taskProgress(note.content) !== null;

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

  const set = (patch: NotePatch) => void changeNote(note, patch);

  // Finger-sized on a phone.
  const pad = isMobile ? "min-h-11 px-3" : "px-2 py-0.5";

  const field = `min-w-0 max-w-full rounded bg-white/60 text-black ${isMobile ? "min-h-11 px-2" : "px-1 py-0.5"}`;

  const action = `inline-flex items-center gap-1 rounded bg-black/10 hover:bg-black/20 active:bg-black/20 ${pad}`;

  return (
    <div className="flex-1 space-y-2 overflow-x-hidden overflow-y-auto px-3 py-2 text-xs">
      <button
        type="button"
        onClick={onBack}
        className={`inline-flex items-center gap-1 rounded bg-black/15 font-semibold hover:bg-black/25 ${pad}`}
      >
        <Icon name="back" />

        {t("note.back")}
      </button>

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

      <Row label={t("note.paper")} icon="note">
        <select
          value={note.paper ?? ""}
          onChange={(e) => set({ paper: PAPERS.find((p) => p === e.target.value) ?? null })}
          className={field}
        >
          {[null, ...PAPERS].map((paper) => (
            <option key={paper ?? ""} value={paper ?? ""}>
              {t(`paper.${paper ?? "plain"}`)}
            </option>
          ))}
        </select>
      </Row>

      <TagEditor noteId={note.id} />

      <label className={`flex items-center gap-2 ${isMobile ? "min-h-11" : ""}`}>
        <input
          type="checkbox"
          checked={note.local_only === 0}
          onChange={(e) => void setLocalOnly(note.id, !e.target.checked)}
          className={isMobile ? "size-5" : ""}
        />

        <Icon name="sync" />

        <span>
          {t("note.sync")}

          <span className="block opacity-70">{t("note.syncHint")}</span>
        </span>
      </label>

      {/* key: start the form over when the saved reminder changes */}
      {reminder !== undefined && (
        <ReminderEditor key={reminder?.updated_at ?? "new"} noteId={note.id} reminder={reminder} />
      )}

      {props.actions !== false && (
        <div className={`flex flex-wrap pt-1 ${isMobile ? "gap-2" : "gap-1"}`}>
          <button
            type="button"
            // Windows: a window of its own in the middle of the screen; a phone has room for the dialog.
            onClick={() => (isMobile ? setRenaming(true) : void openRename(note.id, t("note.renameTitle")))}
            className={action}
          >
            <Icon name="edit" />

            {t("note.rename")}
          </button>

          {!locked && (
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
          )}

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

          <button
            type="button"
            aria-pressed={locked}
            onClick={() => set({ locked: locked ? 0 : 1 })}
            className={action}
          >
            <Icon name={locked ? "unlock" : "lock"} />

            {locked ? t("note.unlock") : t("note.lock")}
          </button>

          <button
            type="button"
            aria-pressed={note.fill_in === 1}
            onClick={() => set({ fill_in: note.fill_in === 1 ? 0 : 1 })}
            className={`${action} aria-pressed:bg-black/25`}
          >
            <Icon name={note.fill_in === 1 ? "check" : "template"} />

            {t("fill.mark")}
          </button>

          {note.fill_in === 1 && onFill && (
            <button type="button" onClick={onFill} className={action}>
              <Icon name="template" />

              {t("fill.open")}
            </button>
          )}

          {!locked && (
            <button
              type="button"
              onClick={() => {
                onBack();

                insertDateTime(editor, lang);
              }}
              className={action}
            >
              <Icon name="edit" />

              {t("note.insertDate")}
            </button>
          )}

          {!locked && (
            <button
              type="button"
              onClick={() => {
                onBack();

                openPalette();
              }}
              className={action}
            >
              <Icon name="link" />

              {t("link.add")}
            </button>
          )}

          <button type="button" onClick={() => void showNoteInfo(note, lang)} className={action}>
            <Icon name="info" />

            {t("info.title")}
          </button>

          <button type="button" onClick={onArchive} className={action}>
            <Icon name={note.archived_at === null ? "archive" : "restore"} />

            {note.archived_at === null ? t("note.archive") : t("note.unarchive")}
          </button>

          <button
            type="button"
            onClick={() =>
              void duplicateNote(note).then((id) => {
                recordNew(id);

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

          {isMobile && (
            <button
              type="button"
              onClick={() => void shareNote(note).catch((e: unknown) => setError(String(e)))}
              className={action}
            >
              <Icon name="upload" />

              {t("note.share")}
            </button>
          )}

          <button type="button" onClick={() => exportAs("md")} className={action}>
            <Icon name="download" />

            {t("note.exportMarkdown")}
          </button>

          <button type="button" onClick={() => exportAs("txt")} className={action}>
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
      )}

      {renaming && <RenameDialog note={note} onClose={() => setRenaming(false)} />}

      {done && (
        <p role="status">
          {t(done === "duplicated" ? "note.duplicated" : done === "exported" ? "note.exported" : "template.saved")}
        </p>
      )}

      {error && <p role="alert">{error}</p>}

      <Backlinks noteId={note.id} onOpen={props.onOpenNote} />

      <HistoryList noteId={note.id} currentText={note.content_text} onRestored={onBack} />
    </div>
  );
}
