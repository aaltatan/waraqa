import { describe, expect, it } from "vitest";
import { fromEnvelope, toEnvelope } from "./files";

describe("note envelopes", () => {
  it("keep tag fields through a round trip and drop other unknown fields", () => {
    const fields = {
      title: "t",
      content: "{}",
      contentText: "t",
      contentBase: null,
      color: "yellow",
      textColor: null,
      fontFamily: "Segoe UI",
      fontSize: 14,
      groupId: null,
      pinned: false,
      archivedAt: null,
      trashedAt: null,
      createdAt: 1,
      updatedAt: 1,
      "tag:work": true,
      deleted: false,
    };

    const envelope = toEnvelope("n1", "note", { fields, clocks: { content: "1", "tag:work": "1", "tag:gone": "2" } });

    const tampered = { ...envelope, payload: envelope.payload.replace("{", '{"tag:bad":"yes","junk":1,') };

    const doc = fromEnvelope({ ...tampered, type: "note" });

    expect(doc.fields).toEqual(fields);

    expect(doc.clocks["tag:gone"]).toBe("2");
  });
});
