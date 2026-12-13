import { describe, expect, it } from "vitest";
import { diffLines } from "./diff";

const show = (before: string, after: string) =>
  diffLines(before, after).map((l) => ({ same: " ", added: "+", removed: "-" })[l.kind] + l.text);

describe("diffLines", () => {
  it("marks added, removed and unchanged lines", () => {
    expect(show("milk\nbread\neggs", "milk\neggs\ntea")).toEqual([" milk", "-bread", " eggs", "+tea"]);
  });

  it("shows a changed line as removed, then added", () => {
    expect(show("a\nحليب\nb", "a\nحليب وخبز\nb")).toEqual([" a", "-حليب", "+حليب وخبز", " b"]);
  });

  it("handles empty and equal texts", () => {
    expect(show("", "")).toEqual([]);

    expect(show("", "new")).toEqual(["+new"]);

    expect(show("old", "")).toEqual(["-old"]);

    expect(show("same\n\ntext", "same\n\ntext")).toEqual([" same", " ", " text"]);
  });
});
