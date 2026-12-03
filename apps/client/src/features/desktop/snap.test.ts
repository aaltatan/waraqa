import { describe, expect, it } from "vitest";
import { snap } from "./snap";

const screen = { x: 0, y: 0, width: 1000, height: 800 };

const note = (x: number, y: number) => ({ x, y, width: 200, height: 150 });

describe("snap", () => {
  it("snaps to the screen edges when close", () => {
    expect(snap(note(8, 795 - 150), screen, [], 12)).toEqual({ x: 0, y: 650 });

    expect(snap(note(1000 - 200 - 5, 300), screen, [], 12)).toEqual({ x: 800, y: 300 });
  });

  it("leaves a note alone when nothing is near", () => {
    expect(snap(note(300, 300), screen, [], 12)).toEqual({ x: 300, y: 300 });
  });

  it("puts a note against a neighbour's side and lines up its top", () => {
    expect(snap(note(509, 205), screen, [note(300, 200)], 12)).toEqual({ x: 500, y: 200 });
  });

  it("ignores notes that are far away in the other direction", () => {
    expect(snap(note(509, 600), screen, [note(300, 100)], 12)).toEqual({ x: 509, y: 600 });
  });

  it("picks the nearest edge", () => {
    expect(snap(note(504, 300), screen, [note(300, 300), note(706, 300)], 12)).toEqual({ x: 506, y: 300 });
  });
});
