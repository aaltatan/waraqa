import { register, unregisterAll } from "@tauri-apps/plugin-global-shortcut";
import { error as logError } from "@tauri-apps/plugin-log";
import { create } from "zustand";
import type { DeviceSettings, HotkeyAction } from "../settings/settings";

/** Accelerators that failed to register (shown in Settings). */
export const useHotkeyFailures = create<{ failed: string[] }>(() => ({ failed: [] }));

let applied = "";

export async function applyHotkeys(hotkeys: DeviceSettings["hotkeys"], actions: Record<HotkeyAction, () => unknown>) {
  const key = JSON.stringify(hotkeys);

  if (key === applied) {
    return;
  }

  applied = key;

  await unregisterAll();

  const failed: string[] = [];

  for (const [action, accelerator] of Object.entries(hotkeys) as [HotkeyAction, string][]) {
    if (!accelerator) {
      continue;
    }

    try {
      await register(accelerator, (e) => {
        if (e.state === "Pressed") {
          void actions[action]();
        }
      });
    } catch (e) {
      failed.push(accelerator);

      void logError(`hotkey ${accelerator}: ${String(e)}`);
    }
  }

  useHotkeyFailures.setState({ failed });
}

/** Turns a keydown into an accelerator like "Ctrl+Alt+N"; null while only modifiers are held. */
export function acceleratorFromEvent(
  e: Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey">,
): string | null {
  if (["Control", "Alt", "Shift", "Meta"].includes(e.key)) {
    return null;
  }

  const key = e.code.replace(/^Key/, "").replace(/^Digit/, "");

  const parts = [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", e.metaKey && "Super", key];

  return parts.filter(Boolean).join("+");
}
