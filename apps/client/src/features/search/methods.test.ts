import { describe, expect, it } from "vitest";
import { cosine, fold, matches, parse, ratio, searchWith, trigrams, VECTOR_MIN, vectorScore } from "./methods";

// Ported from salariez/tests/domain/shared/test_search.py, so both apps search alike.

describe("fold", () => {
  it.each([
    ["مُحَمَّد", "محمد"],
    ["أحمد إبراهيم آمنة ٱلله", "احمد ابراهيم امنه الله"],
    ["مصطفى", "مصطفي"],
    ["مسؤول رئيس", "مسوول رييس"],
    ["رقم ١٢٣ و ۴۵۶", "رقم 123 و 456"],
    ["كـــتاب", "كتاب"],
    ["  Aleppo   UNIVERSITY ", "aleppo university"],
    ["کتاب ہالة ی", "كتاب هاله ي"],
    ["محمد‏ علي​", "محمد علي"],
    ["الصلوٰة", "الصلوه"],
  ])("%s → %s", (text, folded) => {
    expect(fold(text)).toBe(folded);
  });
});

describe("parse", () => {
  it.each(["keywords", "whole_words", "vector", "fuzzy"] as const)("%s splits words and takes !word out", (m) => {
    expect(parse(" حلب  !إدلب ! جامعة ", m)).toEqual({ include: ["حلب", "جامعه"], exclude: ["ادلب"] });
  });

  it.each(["straight", "starts_with", "exact"] as const)("%s keeps the whole text as one term", (m) => {
    expect(parse(" جامعة  !حلب ", m)).toEqual({ include: ["جامعه !حلب"], exclude: [] });
  });

  it("finds no terms in empty text", () => {
    expect(parse("  ! ", "keywords")).toEqual({ include: [], exclude: [] });

    expect(parse("   ", "exact")).toEqual({ include: [], exclude: [] });
  });
});

describe("ratio (difflib)", () => {
  it("matches Python's SequenceMatcher.ratio()", () => {
    expect(ratio("abcd", "bcde")).toBeCloseTo(0.75);

    expect(ratio("محمود", "محمد")).toBeCloseTo(8 / 9);

    expect(ratio("", "")).toBe(1);

    expect(ratio("abc", "xyz")).toBe(0);
  });
});

describe("fuzzy", () => {
  const holds = (q: string, texts: string[]) => matches("fuzzy", parse(q, "fuzzy"), texts.map(fold));

  it("holds on a near word or a substring", () => {
    expect(holds("محمود", ["محمد الأحمد"])).toBe(true);

    expect(holds("احمد", ["محمد الأحمد"])).toBe(true);

    expect(holds("خالد", ["محمد الأحمد"])).toBe(false);
  });

  it("needs three letters beyond substrings", () => {
    expect(holds("مح", ["علي"])).toBe(false);

    expect(holds("عل", ["علي"])).toBe(true);
  });

  it("excludes and needs every term", () => {
    expect(holds("محمد حلب", ["محمد", "حلب"])).toBe(true);

    expect(holds("محمد دمشق", ["محمد", "حلب"])).toBe(false);

    expect(holds("محمد !حلب", ["محمد", "حلب"])).toBe(false);
  });
});

describe("vector", () => {
  const count = (s: string) => Object.fromEntries(trigrams(s));

  it("pads each word into trigrams", () => {
    expect(count("علي حسن")).toEqual({ " عل": 1, علي: 1, "لي ": 1, " حس": 1, حسن: 1, "سن ": 1 });

    expect(count("و")).toEqual({ " و ": 1 });

    expect(trigrams("  ").size).toBe(0);
  });

  it("takes the cosine of gram vectors", () => {
    expect(cosine(trigrams("حلب"), trigrams("حلب"))).toBeCloseTo(1);

    expect(cosine(trigrams("حلب"), trigrams("دمشق"))).toBe(0);

    expect(cosine(trigrams(""), trigrams("حلب"))).toBe(0);
  });

  it("ranks a misspelling above another word", () => {
    const terms = parse("لبنن", "vector");

    expect(vectorScore(terms, ["لبنان"])).toBeGreaterThanOrEqual(VECTOR_MIN);

    expect(vectorScore(terms, ["لبنان"])).toBeGreaterThan(vectorScore(terms, ["الاردن"]));

    expect(vectorScore(terms, ["الاردن"])).toBeLessThan(VECTOR_MIN);
  });

  it("ignores word order, takes the best line and excludes", () => {
    expect(vectorScore(parse("السعوديه العربيه", "vector"), ["x", "العربيه السعوديه"])).toBeCloseTo(1);

    expect(vectorScore(parse("لبنان !بيروت", "vector"), ["لبنان", "بيروت"])).toBe(0);
  });
});

describe("searchWith over notes", () => {
  const notes = [
    { id: "a", title: "Shopping", content_text: "milk\nبيض\nالحليب" },
    { id: "b", title: "Ali Hasan", content_text: "call about the contract" },
    { id: "c", title: "Alia", content_text: "Damascus trip\nsyrian food" },
  ];

  it.each([
    ["keywords", "ali", ["b", "c"]],
    ["straight", "about the", ["b"]],
    ["whole_words", "ali", ["b"]],
    ["fuzzy", "damaskus", ["c"]],
    ["starts_with", "dam", ["c"]],
    ["exact", "syrian food", ["c"]],
    ["keywords", "حليب", ["a"]],
    ["keywords", "ali !contract", ["c"]],
  ] as const)("%s %j", (method, query, ids) => {
    expect(searchWith(method, query, notes)).toEqual(ids);
  });

  it("orders vector matches closest first, and an empty query keeps every note", () => {
    expect(searchWith("vector", "alia", notes)[0]).toBe("c");

    expect(searchWith("exact", "  ", notes)).toEqual(["a", "b", "c"]);
  });
});
