import { useState } from "react";
import { useT } from "../settings/settings";
import { exportBackup, importBackup } from "./backup";

/** Settings: save everything to one JSON file, or bring a file back. */
export function BackupSection() {
  const t = useT();

  const [message, setMessage] = useState("");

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

  const button = "rounded border border-gray-300 bg-white px-3 py-1.5 hover:bg-gray-100";

  return (
    <section className="space-y-3">
      <h2 className="font-semibold">{t("backup.title")}</h2>

      <p className="text-gray-600">{t("backup.explain")}</p>

      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} onClick={() => run(exportBackup, "backup.exported")}>
          {t("backup.export")}
        </button>

        <button type="button" className={button} onClick={() => run(importBackup, "backup.imported")}>
          {t("backup.import")}
        </button>
      </div>

      {message && <p role="status">{message}</p>}
    </section>
  );
}
