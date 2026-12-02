import { describe, expect, it } from "vitest";
import { uuidv7 } from "./ids";

describe("uuidv7", () => {
  it("has the v7 version and RFC variant bits", () => {
    const id = uuidv7();

    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it("encodes the timestamp so later ids sort after earlier ones", () => {
    const ids = [1, 1_700_000_000_000, 1_700_000_000_001, 4_102_444_800_000].map((t) => uuidv7(t));

    expect([...ids].sort()).toEqual(ids);

    expect(uuidv7(0x0123456789ab).slice(0, 13)).toBe("01234567-89ab");
  });
});
