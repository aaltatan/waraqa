import { describe, expect, it } from "vitest";
import { keepRule, VERSION_GAP } from "./keepRule";

const body = (text: string) => ({ content: `{"t":"${text}"}`, content_text: text });

describe("keepRule", () => {
  it("keeps the first version, but never an empty body", () => {
    expect(keepRule(body("hello"), null, 0, false)).toBe(true);

    expect(keepRule(body("  "), null, 0, true)).toBe(false);
  });

  it("keeps at most one version per gap while typing, unless forced", () => {
    const last = { ...body("old"), created_at: 1_000 };

    expect(keepRule(body("new"), last, 1_000 + VERSION_GAP - 1, false)).toBe(false);

    expect(keepRule(body("new"), last, 1_000 + VERSION_GAP, false)).toBe(true);

    expect(keepRule(body("new"), last, 1_001, true)).toBe(true);
  });

  it("never keeps a body identical to the last version", () => {
    expect(keepRule(body("same"), { ...body("same"), created_at: 0 }, VERSION_GAP * 5, true)).toBe(false);
  });
});
