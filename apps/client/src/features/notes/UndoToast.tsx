import { useEffect } from "react";
import { isMobile } from "../../lib/platform";
import { useT } from "../settings/settings";
import { undo, useUndo } from "./undo";

const SHOW_MS = 6000;

/** "Moved to trash · Undo" after a note was trashed or archived. Render once per window. */
export function UndoToast() {
  const t = useT();

  const toast = useUndo((s) => s.toast);

  useEffect(() => {
    if (!toast) {
      return;
    }

    const timer = setTimeout(() => useUndo.setState({ toast: null }), SHOW_MS);

    return () => clearTimeout(timer);
  }, [toast]);

  if (!toast) {
    return null;
  }

  return (
    <div
      role="status"
      className={`pointer-events-none fixed inset-x-0 z-50 flex justify-center px-4 ${isMobile ? "bottom-24" : "bottom-4"}`}
    >
      <div className="pointer-events-auto flex items-center gap-3 rounded-lg bg-gray-900 py-2 ps-4 pe-2 text-sm text-white shadow-lg">
        <span>{t(toast.label)}</span>

        <button
          type="button"
          onClick={() => void undo()}
          className={`rounded px-2 font-semibold text-amber-300 hover:bg-white/10 ${isMobile ? "h-10" : "h-7"}`}
        >
          {t("undo.undo")}
        </button>
      </div>
    </div>
  );
}
