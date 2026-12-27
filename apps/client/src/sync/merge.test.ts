import { describe, expect, it } from "vitest";
import { createClock } from "../lib/hlc";
import { merge, recordLocal, type Doc } from "./merge";

const A = "019a0000-0000-7000-8000-00000000000a";

const B = "019a0000-0000-7000-8000-00000000000b";

const note = (content: string, extra: Record<string, unknown> = {}) => ({
  title: content,
  content,
  contentText: content,
  color: "yellow",
  deleted: false,
  ...extra,
});

function mergeAll(docs: Doc[]): Doc | null {
  return docs.reduce<Doc | null>((acc, d) => merge("note", acc, d).doc, null);
}

function shuffled<T>(items: T[], seed: number): T[] {
  const out = [...items];

  let s = seed;

  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 1_103_515_245 + 12_345) % 2 ** 31;

    const j = s % (i + 1);

    [out[i], out[j]] = [out[j], out[i]];
  }

  return out;
}

describe("recordLocal", () => {
  it("returns null when nothing changed", () => {
    const clock = createClock(A, () => 1);

    const first = recordLocal("note", null, note("a"), clock.now);

    expect(first).not.toBeNull();

    expect(recordLocal("note", first, note("a"), clock.now)).toBeNull();
  });

  it("bumps only the changed field, and the body's group together", () => {
    const clock = createClock(A, () => 1);

    const v1 = recordLocal("note", null, note("a"), clock.now) as Doc;

    const v2 = recordLocal("note", v1, note("a", { color: "blue" }), clock.now) as Doc;

    expect(v2.clocks.color > v1.clocks.color).toBe(true);

    expect(v2.clocks.content).toBe(v1.clocks.content);

    const v3 = recordLocal("note", v2, note("b", { color: "blue" }), clock.now) as Doc;

    expect(v3.clocks.content > v2.clocks.content).toBe(true);

    expect(v3.fields.contentBase).toBe(v1.clocks.content);
  });
});

describe("merge", () => {
  it("takes a follow-up edit without a conflict", () => {
    const a = createClock(A, () => 1);

    const b = createClock(B, () => 2);

    const v1 = recordLocal("note", null, note("one"), a.now) as Doc;

    b.see(v1.clocks.content);

    const v2 = recordLocal("note", v1, note("one two"), b.now) as Doc;

    const result = merge("note", v1, v2);

    expect(result.doc.fields.content).toBe("one two");

    expect(result.conflict).toBeNull();

    expect(merge("note", v2, v1).conflict).toBeNull();
  });

  it("sees no conflict when one side edited the body twice and the other only changed the color", () => {
    const a = createClock(A, () => 1);

    const b = createClock(B, () => 2);

    const v1 = recordLocal("note", null, note("one"), a.now) as Doc;

    b.see(v1.clocks.content);

    // A types twice; B, still on v1, only recolors.
    const v2 = recordLocal("note", v1, note("one two"), a.now) as Doc;

    const v3 = recordLocal("note", v2, note("one two three"), a.now) as Doc;

    const pink = recordLocal("note", v1, note("one", { color: "pink" }), b.now) as Doc;

    for (const [local, remote] of [
      [v3, pink],
      [pink, v3],
    ]) {
      const result = merge("note", local, remote);

      expect(result.conflict).toBeNull();

      expect(result.doc.fields.content).toBe("one two three");

      expect(result.doc.fields.color).toBe("pink");
    }
  });

  it("still sees a conflict when a device without body history (an older app version) edited concurrently", () => {
    const a = createClock(A, () => 1);

    const b = createClock(B, () => 2);

    const v1 = recordLocal("note", null, note("one"), a.now) as Doc;

    b.see(v1.clocks.content);

    const v2 = recordLocal("note", v1, note("one from A"), a.now) as Doc;

    const old = recordLocal("note", v1, note("one from B"), b.now) as Doc;

    delete old.fields.contentBases;

    expect(merge("note", v2, old).conflict).not.toBeNull();

    expect(merge("note", old, v2).conflict).not.toBeNull();
  });

  it("keeps the ten latest body clocks", () => {
    const a = createClock(A, () => 1);

    let doc = recordLocal("note", null, note("0"), a.now) as Doc;

    const clocks = [doc.clocks.content];

    for (let i = 1; i <= 12; i++) {
      doc = recordLocal("note", doc, note(String(i)), a.now) as Doc;

      clocks.unshift(doc.clocks.content);
    }

    expect(doc.fields.contentBases).toEqual(clocks.slice(1, 11));

    expect(doc.fields.contentBase).toBe(clocks[1]);
  });

  it("keeps the newer of two concurrent bodies and reports the other", () => {
    const a = createClock(A, () => 1);

    const b = createClock(B, () => 1);

    const base = recordLocal("note", null, note("base"), a.now) as Doc;

    const fromA = recordLocal("note", base, note("edited on A"), a.now) as Doc;

    const fromB = recordLocal("note", base, note("edited on B"), b.now) as Doc;

    const onA = merge("note", fromA, fromB);

    const onB = merge("note", fromB, fromA);

    expect(onA.doc).toEqual(onB.doc);

    expect(onA.conflict).not.toBeNull();

    expect(onB.conflict).not.toBeNull();

    const loser = onA.doc.fields.content === "edited on A" ? "edited on B" : "edited on A";

    expect(onA.conflict?.content).toBe(loser);
  });

  it("sees no conflict when both devices hold the same text without a shared history (a new account)", () => {
    const a = recordLocal("note", null, note("same"), createClock(A, () => 1).now);

    const b = recordLocal("note", null, note("same"), createClock(B, () => 2).now);

    if (!a || !b) {
      throw new Error("not recorded");
    }

    expect(merge("note", a, b).conflict).toBeNull();

    expect(merge("note", b, a)).toEqual(merge("note", a, b));
  });

  it("merges different fields edited on two devices", () => {
    const a = createClock(A, () => 1);

    const b = createClock(B, () => 1);

    const base = recordLocal("note", null, note("x"), a.now) as Doc;

    const colored = recordLocal("note", base, note("x", { color: "pink" }), a.now) as Doc;

    const edited = recordLocal("note", base, note("y"), b.now) as Doc;

    const result = merge("note", colored, edited).doc;

    expect(result.fields.color).toBe("pink");

    expect(result.fields.content).toBe("y");
  });

  it("gives the same result in any order, applied once or many times", () => {
    const a = createClock(A, () => 10);

    const b = createClock(B, () => 10);

    const base = recordLocal("note", null, note("base"), a.now) as Doc;

    const versions: Doc[] = [base];

    let onA = base;

    let onB = base;

    for (let i = 0; i < 6; i++) {
      onA = recordLocal("note", onA, note(`a${i}`, { color: i % 2 ? "blue" : "green" }), a.now) as Doc;

      onB = recordLocal("note", onB, note(`b${i}`, { deleted: i === 3, pinned: i % 3 === 0 }), b.now) as Doc;

      versions.push(onA, onB);
    }

    const expected = mergeAll(versions);

    for (let seed = 1; seed <= 50; seed++) {
      const withRepeats = shuffled([...versions, ...versions.slice(0, seed % versions.length)], seed);

      expect(mergeAll(withRepeats)).toEqual(expected);
    }
  });

  it("lets a later restore beat an earlier delete", () => {
    const a = createClock(A, () => 1);

    const v1 = recordLocal("group", null, { name: "Work", deleted: false }, a.now) as Doc;

    const deleted = recordLocal("group", v1, { name: "Work", deleted: true }, a.now) as Doc;

    const restored = recordLocal("group", deleted, { name: "Work", deleted: false }, a.now) as Doc;

    expect(merge("group", restored, deleted).doc.fields.deleted).toBe(false);

    expect(merge("group", deleted, restored).doc.fields.deleted).toBe(false);
  });

  it("merges tags added and removed on different devices one by one", () => {
    const a = createClock(A, () => 1);

    const b = createClock(B, () => 1);

    const base = recordLocal("note", null, note("x", { "tag:work": true, "tag:old": true }), a.now) as Doc;

    // A adds "home"; B removes "old" and adds "urgent", at the same time.
    const onA = recordLocal(
      "note",
      base,
      note("x", { "tag:work": true, "tag:old": true, "tag:home": true }),
      a.now,
    ) as Doc;

    const onB = recordLocal("note", base, note("x", { "tag:work": true, "tag:urgent": true }), b.now) as Doc;

    const tags = (d: Doc) =>
      Object.keys(d.fields)
        .filter((k) => k.startsWith("tag:"))
        .sort();

    const expected = ["tag:home", "tag:urgent", "tag:work"];

    expect(tags(merge("note", onA, onB).doc)).toEqual(expected);

    expect(tags(merge("note", onB, onA).doc)).toEqual(expected);
  });
});
