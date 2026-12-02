/** RFC 5545 subset: FREQ=DAILY|WEEKLY|MONTHLY|YEARLY;INTERVAL=n. */

export const FREQS = ["DAILY", "WEEKLY", "MONTHLY", "YEARLY"] as const;

export type Freq = (typeof FREQS)[number];

export type Rule = { freq: Freq; interval: number };

function isFreq(value: string | undefined): value is Freq {
  return FREQS.some((f) => f === value);
}

export function parseRule(text: string | null): Rule | null {
  if (!text) {
    return null;
  }

  const parts = new Map(text.split(";").map((p) => p.split("=") as [string, string]));

  const freq = parts.get("FREQ");

  if (!isFreq(freq)) {
    return null;
  }

  return { freq, interval: Math.max(1, Number.parseInt(parts.get("INTERVAL") ?? "1", 10) || 1) };
}

export function formatRule(rule: Rule): string {
  return `FREQ=${rule.freq};INTERVAL=${rule.interval}`;
}

/** The k-th occurrence, computed from the start (not chained), so Jan 31 monthly gives Feb 28 then Mar 31. */
function occurrence(start: Date, rule: Rule, k: number): Date {
  const n = k * rule.interval;

  if (rule.freq === "DAILY" || rule.freq === "WEEKLY") {
    const d = new Date(start);

    d.setDate(d.getDate() + n * (rule.freq === "WEEKLY" ? 7 : 1));

    return d;
  }

  const months = rule.freq === "MONTHLY" ? n : 12 * n;

  const d = new Date(start.getFullYear(), start.getMonth() + months, 1, start.getHours(), start.getMinutes());

  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();

  d.setDate(Math.min(start.getDate(), lastDay));

  return d;
}

/**
 * First occurrence of the series starting at `start` that is later than `after`.
 * Uses the device's local time, so a 9:00 reminder stays at 9:00 across DST changes.
 */
export function nextOccurrence(start: number, rule: Rule, after: number): number {
  for (let k = 0; ; k++) {
    const t = occurrence(new Date(start), rule, k).getTime();

    if (t > after) {
      return t;
    }
  }
}
