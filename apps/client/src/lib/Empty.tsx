import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

/** What a list shows when it has no notes: an icon, a sentence, and maybe the next step. */
export function Empty({ icon, text, children }: { icon: IconName; text: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-16 text-center text-gray-500">
      <Icon name={icon} className="size-8 opacity-60" />

      <p>{text}</p>

      {children}
    </div>
  );
}
