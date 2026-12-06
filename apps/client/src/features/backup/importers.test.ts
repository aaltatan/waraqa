import { describe, expect, it } from "vitest";
import { bodyOf, fromKeep, fromStickyNotes } from "./importers";

const keep = (extra: object) => ({
  color: "YELLOW",
  isTrashed: false,
  isPinned: true,
  isArchived: false,
  title: "Shopping",
  userEditedTimestampUsec: 1_700_000_000_000_000,
  createdTimestampUsec: 1_600_000_000_000_000,
  labels: [{ name: "home" }],
  ...extra,
});

describe("fromKeep", () => {
  it("reads a checklist note with its look, dates and labels", () => {
    const note = fromKeep(keep({ listContent: [{ text: "milk", isChecked: true }, { text: "bread", isChecked: false }] }));

    expect(note).toMatchObject({
      title: "Shopping",
      color: "yellow",
      pinned: true,
      createdAt: 1_600_000_000_000,
      updatedAt: 1_700_000_000_000,
      labels: ["home"],
    });

    const body = bodyOf(note ?? fail());

    expect(body.text).toBe("Shopping\nmilk\nbread");

    expect(JSON.stringify(body.content)).toContain('"type":"taskList"');
  });

  it("skips trashed notes and files that aren't notes", () => {
    expect(fromKeep(keep({ textContent: "x", isTrashed: true }))).toBeNull();

    expect(fromKeep({ some: "other file" })).toBeNull();
  });

  it("maps colors Waraqa doesn't have onto close ones", () => {
    expect(fromKeep(keep({ textContent: "x", color: "TEAL" }))?.color).toBe("green");

    expect(fromKeep(keep({ textContent: "x", color: "NEW_COLOR" }))?.color).toBe("white");
  });
});

describe("fromStickyNotes", () => {
  const ticks = (ms: number) => ms * 10_000 + 621_355_968_000_000_000;

  it("strips the paragraph ids and reads theme and dates", () => {
    const note = fromStickyNotes(
      {
        Text: "\\id=0d1b4c3e-aaaa-bbbb-cccc-1234567890ab Call Ali\n\\id=1d1b4c3e-aaaa-bbbb-cccc-1234567890ab about Monday",
        Theme: "Green",
        CreatedAt: ticks(1_000),
        UpdatedAt: ticks(2_000),
        DeletedAt: null,
      },
      9_999,
    );

    expect(note).toMatchObject({ text: "Call Ali\nabout Monday", color: "green", createdAt: 1_000, updatedAt: 2_000 });
  });

  it("skips deleted and empty notes, and copes without dates", () => {
    expect(fromStickyNotes({ Text: "x", DeletedAt: ticks(5) }, 1)).toBeNull();

    expect(fromStickyNotes({ Text: "\\id=ab " }, 1)).toBeNull();

    expect(fromStickyNotes({ Text: "plain" }, 42)).toMatchObject({ createdAt: 42, updatedAt: 42, color: "yellow" });
  });
});

function fail(): never {
  throw new Error("expected a note");
}
