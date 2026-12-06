import { useMemo } from "react";
import { useT } from "../settings/settings";
import { taskProgress } from "./checklist";

/** "3/7" beside a note's title when its body has a checklist; nothing otherwise. */
export function TaskBadge({ content, className = "" }: { content: string; className?: string }) {
  const t = useT();

  const progress = useMemo(() => taskProgress(content), [content]);

  if (!progress) {
    return null;
  }

  return (
    <span
      title={t("note.tasksDone", { done: progress.done, total: progress.total })}
      aria-label={t("note.tasksDone", { done: progress.done, total: progress.total })}
      className={`shrink-0 rounded bg-black/10 px-1 text-[0.7rem] tabular-nums ${className}`}
    >
      {progress.done}/{progress.total}
    </span>
  );
}
