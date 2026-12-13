import { create } from "zustand";

/** What the Notes Manager shows. `group`: undefined = all notes, null = notes without a group. */
export type ManagerView =
  | { kind: "notes"; group?: string | null }
  | { kind: "reminders" }
  | { kind: "archive" }
  | { kind: "trash" }
  | { kind: "settings" };

/**
 * `locate`: a note whose card should be shown (Note menu → Locate in Notes Manager); once its card is
 * scrolled into view it moves to `flash`, which outlines the card for a moment.
 */
export const useManagerView = create<{ view: ManagerView; locate: string | null; flash: string | null }>(() => ({
  view: { kind: "notes" },
  locate: null,
  flash: null,
}));

export function setView(view: ManagerView) {
  useManagerView.setState({ view });
}

export function locate(id: string) {
  useManagerView.setState({ view: { kind: "notes" }, locate: id });
}
