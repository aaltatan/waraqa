import { describe, expect, it, vi } from "vitest";

// backup.ts reads files through Tauri plugins; the merge under test doesn't use them.
vi.mock("@tauri-apps/plugin-dialog", () => ({}));

vi.mock("@tauri-apps/plugin-fs", () => ({}));

vi.mock("../../db", () => ({}));

vi.mock("@tauri-apps/plugin-log", () => ({}));

vi.mock("@tauri-apps/api/path", () => ({}));

const { mergePrefs, staleBackups } = await import("./backup");

const { Prefs } = await import("../settings/settings");

const template = (id: string) => ({
  id,
  name: id,
  content: "{}",
  contentText: "",
  color: "yellow",
  fontFamily: "JetBrains Mono",
  fontSize: 14,
});

describe("staleBackups", () => {
  it("deletes all but the newest automatic backups, and never other files", () => {
    const names = [
      "waraqa-2026-12-01.json",
      "waraqa-2026-12-03.json",
      "waraqa-2026-12-02.json",
      "notes-i-saved.json",
      "waraqa-2026-11-30.json",
    ];

    expect(staleBackups(names, 2)).toEqual(["waraqa-2026-12-01.json", "waraqa-2026-11-30.json"]);

    expect(staleBackups(names.slice(0, 2), 7)).toEqual([]);
  });
});

describe("mergePrefs", () => {
  it("keeps today's preferences and adds only the backup's missing templates", () => {
    const current = Prefs.parse({ language: "ar", theme: "dark", templates: [template("a")] });

    const old = Prefs.parse({ language: "en", theme: "light", templates: [{ ...template("a"), name: "old" }, template("b")] });

    const merged = mergePrefs(current, old);

    expect(merged.language).toBe("ar");

    expect(merged.theme).toBe("dark");

    expect(merged.templates.map((t) => `${t.id}:${t.name}`)).toEqual(["a:a", "b:b"]);
  });
});
