import { useMemo } from "react";
import { useT } from "../settings/settings";
import { diffLines } from "./diff";

/** What changes from `before` to `after`, line by line. `hint` says what − and + stand for here. */
export function DiffView({ before, after, hint }: { before: string; after: string; hint: string }) {
  const t = useT();

  const lines = useMemo(() => diffLines(before, after), [before, after]);

  if (lines.every((l) => l.kind === "same")) {
    return <p className="opacity-80">{t("history.sameText")}</p>;
  }

  return (
    <div>
      <p className="opacity-80">{hint}</p>

      <div className="max-h-48 overflow-auto rounded bg-white/40 p-1">
        {lines.map((line, i) => (
          <div
            key={i}
            className={`flex gap-1.5 rounded-sm px-1 ${line.kind === "added" ? "bg-green-500/25" : line.kind === "removed" ? "bg-red-500/25" : "opacity-70"}`}
          >
            {line.kind === "same" ? (
              <span className="w-2 shrink-0" />
            ) : (
              <span className="w-2 shrink-0 select-none" role="img" aria-label={t(`diff.${line.kind}`)}>
                {line.kind === "added" ? "+" : "−"}
              </span>
            )}

            <span
              dir="auto"
              className={`min-w-0 flex-1 break-words whitespace-pre-wrap ${line.kind === "removed" ? "line-through" : ""}`}
            >
              {line.text || " "}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
