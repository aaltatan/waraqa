// @ts-expect-error -- built into Node, but this project has no @types/node
import { DatabaseSync as NodeSqlite } from "node:sqlite";
import { beforeEach, expect, it, vi } from "vitest";

/** The little of node:sqlite used here. */
const DatabaseSync = NodeSqlite as new (path: string) => {
  exec(sql: string): void;
  prepare(sql: string): { all(params: Record<string, unknown>): unknown[] };
};

vi.mock("../../db", () => ({ execute: vi.fn(), select: vi.fn() }));

vi.mock("../../lib/events", () => ({ notifyChange: vi.fn() }));

vi.mock("../../i18n", () => ({ applyDocumentLang: vi.fn(), translate: vi.fn() }));

const db = await import("../../db");

const { savePrefs } = await import("./settings");

let run: (sql: string, params?: unknown[]) => unknown[];

const saved = () => JSON.parse((run("SELECT value FROM settings")[0] as { value: string }).value) as unknown;

beforeEach(() => {
  vi.stubGlobal("window", { matchMedia: () => ({ matches: false, addEventListener: vi.fn() }) });

  vi.stubGlobal("document", {
    documentElement: {
      classList: { toggle: vi.fn() },
      style: { setProperty: vi.fn(), removeProperty: vi.fn() },
    },
  });

  const sqlite = new DatabaseSync(":memory:");

  sqlite.exec("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)");

  run = (sql, params = []) => sqlite.prepare(sql).all(Object.fromEntries(params.map((v, i) => [`$${i + 1}`, v])));

  vi.mocked(db.execute).mockImplementation((sql, params) => Promise.resolve(void run(sql, params)));
});

it("saves only the settings that were changed, so defaults never count as the user's choice", async () => {
  await savePrefs({ language: "ar" });

  await savePrefs({ templates: [] });

  expect(saved()).toEqual({ language: "ar", templates: [] });
});

it("keeps settings of a newer app version", async () => {
  run("INSERT INTO settings VALUES ('all', $1)", [JSON.stringify({ fromNewerApp: [1], theme: "light" })]);

  await savePrefs({ theme: "dark" });

  expect(saved()).toEqual({ fromNewerApp: [1], theme: "dark" });
});

it("replaces a damaged row", async () => {
  run("INSERT INTO settings VALUES ('all', '{oops')");

  await savePrefs({ theme: "dark" });

  expect(saved()).toEqual({ theme: "dark" });
});
