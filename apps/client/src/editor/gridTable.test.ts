import { describe, expect, it } from "vitest";
import { gridColumns } from "./gridTable";

describe("gridColumns", () => {
  it("counts the columns of a border line", () => {
    expect(gridColumns("+------+-------+")).toBe(2);

    expect(gridColumns("  +-+==+---+ ")).toBe(3);
  });

  it("ignores anything else", () => {
    expect(gridColumns("+")).toBe(0);

    expect(gridColumns("+--+--")).toBe(0);

    expect(gridColumns("| a | b |")).toBe(0);

    expect(gridColumns("a +--+")).toBe(0);
  });
});
