import { describe, expect, it, vi } from "vitest";

vi.mock("../../db", () => ({ execute: vi.fn(), select: vi.fn(), update: vi.fn() }));

vi.mock("../../lib/events", () => ({ notifyChange: vi.fn() }));

const { minutesToTomorrowMorning } = await import("./reminders");

describe("snoozing until tomorrow", () => {
  it("counts the minutes to 9:00 the next day", () => {
    expect(minutesToTomorrowMorning(new Date(2026, 11, 9, 22, 30))).toBe(10 * 60 + 30);

    expect(minutesToTomorrowMorning(new Date(2026, 11, 9, 8, 0))).toBe(25 * 60);
  });

  it("goes over the end of a month", () => {
    expect(minutesToTomorrowMorning(new Date(2026, 11, 31, 23, 0))).toBe(10 * 60);
  });
});
