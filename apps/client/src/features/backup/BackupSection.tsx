import { useEffect, useState } from "react";
import { saveDevice, useSettings, useT } from "../settings/settings";
import { autoBackup, backupFolder, exportBackup, importBackup } from "./backup";
import { importFromKeep, importFromStickyNotes } from "./import";
import { isMobile } from "../../lib/platform";
import { Icon } from "../../lib/Icon";

/** Settings: save everything to one JSON file, or bring a file back; daily automatic backups. */
export function BackupSection() {
  const t = useT();

  const lang = useSettings((s) => s.prefs.language);

  const auto = useSettings((s) => s.device.autoBackup);

  const lastBackupAt = useSettings((s) => s.device.lastBackupAt);

  const [message, setMessage] = useState("");

  const [folder, setFolder] = useState("");

  useEffect(() => {
    void backupFolder().then(setFolder, () => undefined);
  }, []);

  const run = (job: () => Promise<number | null>, done: "backup.exported" | "backup.imported") => {
    setMessage("");

    void job().then(
      (count) => count !== null && setMessage(t(done, { count })),
      (e: unknown) => {
        console.error(e);

        setMessage(t("backup.failed"));
      },
    );
  };

  const fromApp = (job: () => Promise<number | null>) => {
    setMessage("");

    void job().then(
      (count) => count !== null && setMessage(t("backup.added", { count })),
      (e: unknown) => {
        const error = e instanceof Error ? e.message : String(e);

        setMessage(error === "sticky_not_found" ? t("backup.stickyNotFound") : t("backup.importFailed", { error }));
      },
    );
  };

  const button = "inline-flex items-center gap-1.5 rounded border border-gray-300 bg-white px-3 py-1.5 hover:bg-gray-100";

  return (
    <section className="space-y-3">
      <h2 className="font-semibold">{t("backup.title")}</h2>

      <p className="text-gray-600">{t("backup.explain")}</p>

      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} onClick={() => run(exportBackup, "backup.exported")}>
          <Icon name="download" />

          {t("backup.export")}
        </button>

        <button type="button" className={button} onClick={() => run(importBackup, "backup.imported")}>
          <Icon name="upload" />

          {t("backup.import")}
        </button>
      </div>

      <p className="text-gray-600">{t("backup.fromOtherApps")}</p>

      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} onClick={() => fromApp(importFromKeep)}>
          <Icon name="upload" />

          {t("backup.fromKeep")}
        </button>

        {!isMobile && (
          <button type="button" className={button} onClick={() => fromApp(importFromStickyNotes)}>
            <Icon name="upload" />

            {t("backup.fromSticky")}
          </button>
        )}
      </div>

      {message && <p role="status">{message}</p>}

      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={auto}
          onChange={(e) => void saveDevice({ autoBackup: e.target.checked }).then(() => autoBackup())}
        />

        {t("backup.auto")}
      </label>

      {auto && (
        <p className="text-sm text-gray-500">
          {lastBackupAt > 0 &&
            t("backup.lastAuto", {
              time: new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" }).format(lastBackupAt),
            })}{" "}
          {folder && <bdi className="break-all">{t("backup.folder", { path: folder })}</bdi>}
        </p>
      )}
    </section>
  );
}
