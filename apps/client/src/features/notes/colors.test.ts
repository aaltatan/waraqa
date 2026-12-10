import { describe, expect, it } from "vitest";
import { colorHex, PALETTE_NAMES, PALETTE_SET_NAMES, readableTextColor } from "./colors";

describe("readableTextColor", () => {
  it("uses dark text on every preset color, in every palette", () => {
    for (const palette of PALETTE_SET_NAMES) {
      for (const name of PALETTE_NAMES) {
        expect(readableTextColor(colorHex(name, false, palette))).toBe("#1f1f1f");
      }
    }
  });

  it("uses light text on every dark-mode preset color", () => {
    for (const name of PALETTE_NAMES) {
      expect(readableTextColor(colorHex(name, true))).toBe("#ffffff");
    }
  });

  it("uses light text on dark custom colors", () => {
    expect(readableTextColor("#000000")).toBe("#ffffff");

    expect(readableTextColor("#1E3A8A")).toBe("#ffffff");
  });

  it("falls back to dark text for anything that isn't #rrggbb", () => {
    expect(readableTextColor("red")).toBe("#1f1f1f");
  });
});

describe("colorHex", () => {
  it("passes custom colors through and ignores prototype names", () => {
    expect(colorHex("#123456")).toBe("#123456");

    expect(colorHex("toString")).toBe("toString");
  });
});
