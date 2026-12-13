import { describe, expect, it, vi } from "vitest";

vi.mock("../../db", () => ({ execute: vi.fn(), select: vi.fn(), update: vi.fn() }));

vi.mock("../../lib/events", () => ({ notifyChange: vi.fn() }));

const { bucketOf, minutesToTomorrowMorning } = await import("./reminders");

describe("the reminders list's headings", () => {
  it("go by the calendar day, not by 24 hours", () => {
    const now = new Date(2026, 11, 31, 22, 0);

    const at = (day: number, hour: number) => bucketOf(new Date(2026, 11, day, hour).getTime(), now);

    expect(at(31, 21)).toBe("overdue");

    expect(at(31, 22)).toBe("overdue");

    expect(at(31, 23)).toBe("today");

    expect(at(32, 0)).toBe("tomorrow");

    expect(at(32, 23)).toBe("tomorrow");

    expect(at(33, 0)).toBe("later");
  });
});

describe("snoozing until tomorrow", () => {
  it("counts the minutes to 9:00 the next day", () => {
    expect(minutesToTomorrowMorning(new Date(2026, 11, 9, 22, 30))).toBe(10 * 60 + 30);

    expect(minutesToTomorrowMorning(new Date(2026, 11, 9, 8, 0))).toBe(25 * 60);
  });

  it("goes over the end of a month", () => {
    expect(minutesToTomorrowMorning(new Date(2026, 11, 31, 23, 0))).toBe(10 * 60);
  });
});
