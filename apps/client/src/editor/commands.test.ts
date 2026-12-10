import { describe, expect, it } from "vitest";
import { recase } from "./commands";

describe("recase", () => {
  it("changes case, leaving Arabic as it is", () => {
    expect(recase("Milk حليب", "upper")).toBe("MILK حليب");

    expect(recase("MILK", "lower")).toBe("milk");
  });

  it("title case capitalizes each word, and continues a word started before the selection", () => {
    expect(recase("buy MILK and don't forget", "title")).toBe("Buy Milk And Don't Forget");

    expect(recase("ILK too", "title", true)).toBe("ilk Too");
  });
});
