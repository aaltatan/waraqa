import { describe, expect, it, vi } from "vitest";
import { countText } from "./info";

vi.mock("../../db", () => ({ select: vi.fn(), execute: vi.fn() }));

describe("countText", () => {
  it("counts words in Arabic and English, and characters without line breaks", () => {
    expect(countText("اشتري حليب\nand  bread")).toEqual({ words: 4, characters: 20 });

    expect(countText("")).toEqual({ words: 0, characters: 0 });
  });
});
