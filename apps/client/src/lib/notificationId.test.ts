import { describe, expect, it } from "vitest";
import { notificationId } from "./ids";

describe("notificationId", () => {
  it("is a stable non-negative 32-bit number per reminder", () => {
    const a = notificationId("01936b2e-7c1a-7000-8000-000000000001");

    expect(a).toBe(notificationId("01936b2e-7c1a-7000-8000-000000000001"));

    expect(Number.isInteger(a) && a >= 0 && a <= 0x7fffffff).toBe(true);

    expect(a).not.toBe(notificationId("01936b2e-7c1a-7000-8000-000000000002"));
  });
});
