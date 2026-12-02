import { describe, expect, it } from "vitest";
import { formatRule, nextOccurrence, parseRule } from "./rrule";

const at = (y: number, m: number, d: number, h = 9) => new Date(y, m - 1, d, h, 0).getTime();

describe("parseRule / formatRule", () => {
  it("round-trips and defaults the interval", () => {
    expect(parseRule("FREQ=WEEKLY;INTERVAL=2")).toEqual({ freq: "WEEKLY", interval: 2 });

    expect(parseRule("FREQ=DAILY")).toEqual({ freq: "DAILY", interval: 1 });

    expect(formatRule({ freq: "MONTHLY", interval: 3 })).toBe("FREQ=MONTHLY;INTERVAL=3");
  });

  it("rejects unknown or empty rules", () => {
    expect(parseRule(null)).toBeNull();

    expect(parseRule("FREQ=HOURLY")).toBeNull();
  });
});

describe("nextOccurrence", () => {
  it("returns the start itself when it is still in the future", () => {
    expect(nextOccurrence(at(2026, 5, 1), { freq: "DAILY", interval: 1 }, at(2026, 4, 1))).toBe(at(2026, 5, 1));
  });

  it("steps daily and weekly with intervals", () => {
    expect(nextOccurrence(at(2026, 5, 1), { freq: "DAILY", interval: 1 }, at(2026, 5, 3, 10))).toBe(at(2026, 5, 4));

    expect(nextOccurrence(at(2026, 5, 1), { freq: "WEEKLY", interval: 2 }, at(2026, 5, 1))).toBe(at(2026, 5, 15));
  });

  it("clamps month ends without drifting", () => {
    const rule = { freq: "MONTHLY", interval: 1 } as const;

    expect(nextOccurrence(at(2026, 1, 31), rule, at(2026, 1, 31))).toBe(at(2026, 2, 28));

    expect(nextOccurrence(at(2026, 1, 31), rule, at(2026, 2, 28))).toBe(at(2026, 3, 31));
  });

  it("handles Feb 29 yearly", () => {
    expect(nextOccurrence(at(2028, 2, 29), { freq: "YEARLY", interval: 1 }, at(2028, 3, 1))).toBe(at(2029, 2, 28));
  });
});
