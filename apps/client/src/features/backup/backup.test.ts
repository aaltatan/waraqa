import { describe, expect, it, vi } from "vitest";

// backup.ts reads files through Tauri plugins; the merge under test doesn't use them.
vi.mock("@tauri-apps/plugin-dialog", () => ({}));

vi.mock("@tauri-apps/plugin-fs", () => ({}));

vi.mock("../../db", () => ({}));

const { mergePrefs } = await import("./backup");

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
