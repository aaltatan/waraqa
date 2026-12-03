import { create } from "zustand";

/** What the Notes Manager shows. `group`: undefined = all notes, null = notes without a group. */
export type ManagerView =
  { kind: "notes"; group?: string | null } | { kind: "archive" } | { kind: "trash" } | { kind: "settings" };

export const useManagerView = create<{ view: ManagerView }>(() => ({ view: { kind: "notes" } }));

export function setView(view: ManagerView) {
  useManagerView.setState({ view });
}
