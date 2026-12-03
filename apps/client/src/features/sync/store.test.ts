import { describe, expect, it, vi } from "vitest";

// store.ts opens the database on import; this test only reads its column map.
vi.mock("../../db", () => ({ execute: vi.fn(), select: vi.fn() }));

vi.mock("../../lib/events", () => ({ notifyChange: vi.fn() }));

const { COLUMNS } = await import("./store");

/** note_windows columns and other per-device state (CLAUDE.md §5.2), in both spellings. */
const DEVICE_LOCAL = [
  "x",
  "y",
  "width",
  "height",
  "monitor_name",
  "monitorName",
  "visible",
  "rolled_up",
  "rolledUp",
  "opacity",
  "always_on_top",
  "alwaysOnTop",
  "z_order",
  "zOrder",
  "has_conflict",
  "hasConflict",
];

describe("synced columns", () => {
  it("never include device-local window state", () => {
    for (const { map } of Object.values(COLUMNS)) {
      for (const [field, column] of Object.entries(map)) {
        expect(DEVICE_LOCAL).not.toContain(field);

        expect(DEVICE_LOCAL).not.toContain(column);
      }
    }
  });

  it("never read the note_windows table", () => {
    expect(Object.values(COLUMNS).map((c) => c.table)).not.toContain("note_windows");
  });
});
