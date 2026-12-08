import { describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-notification", () => ({}));

vi.mock("../../db", () => ({}));

vi.mock("./store", () => ({}));

const { describeChanges } = await import("./notify");

const { translate } = await import("../../i18n");

const t = (key: Parameters<typeof translate>[1], vars?: Record<string, string>) => translate("en", key, vars);

describe("describeChanges", () => {
  it("gives one notification per note, saying new or edited", () => {
    const notices = describeChanges(
      [
        { id: "a", title: "Shopping", isNew: false, device: "Laptop" },
        { id: "b", title: "", isNew: true, device: "Phone" },
      ],
      t,
    );

    expect(notices.map(({ title, body, noteId }) => ({ title, body, noteId }))).toEqual([
      { title: "Shopping", body: "Edited on Laptop", noteId: "a" },
      { title: translate("en", "note.untitled"), body: "New note on Phone", noteId: "b" },
    ]);
  });

  it("keeps one id per note, so an edit replaces that note's earlier notification", () => {
    const once = describeChanges([{ id: "a", title: "x", isNew: false, device: "L" }], t);

    const again = describeChanges([{ id: "a", title: "y", isNew: false, device: "L" }], t);

    expect(once[0]?.id).toBe(again[0]?.id);
  });

  it("sums up many changes per device", () => {
    const changes = ["a", "b", "c", "d"].map((id) => ({ id, title: id, isNew: false, device: "Laptop" }));

    const notices = describeChanges(changes, t);

    expect(notices).toHaveLength(1);

    expect(notices[0]?.title).toBe("4 notes changed on Laptop");

    expect(notices[0]?.noteId).toBeUndefined();
  });
});
