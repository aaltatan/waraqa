import { describe, expect, it } from "vitest";
import { bareWord, normalizeArabic, withBareWords } from "./normalize";

describe("normalizeArabic", () => {
  it("folds hamza forms, alef maqsura, taa marbuta and drops tashkeel and tatweel", () => {
    expect(normalizeArabic("أَحْمَد")).toBe("احمد");

    expect(normalizeArabic("إسلام آمنة مسـتشفى")).toBe("اسلام امنه مستشفي");

    expect(normalizeArabic("مؤتمر شاطئ")).toBe("موتمر شاطي");
  });

  it("turns Arabic digits into Latin ones and leaves English alone", () => {
    expect(normalizeArabic("٢٠٢٦ ۱۲ Notes")).toBe("2026 12 Notes");
  });
});

describe("withBareWords", () => {
  it("adds words without their joined prefixes, keeping short words whole", () => {
    expect(withBareWords("شراء الخبز والحليب")).toBe("شراء الخبز والحليب\nخبز حليب");

    expect(withBareWords("ولد في البيت")).toBe("ولد في البيت\nبيت");

    expect(withBareWords("milk")).toBe("milk");

    expect(["حليب", "الحليب", "والحليب"].map(bareWord)).toEqual(["حليب", "حليب", "حليب"]);
  });
});
