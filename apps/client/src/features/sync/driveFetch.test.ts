import { beforeEach, describe, expect, it, vi } from "vitest";
import { TimedOut } from "../../sync/transport/transport";
import { driveFetch } from "./driveFetch";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));

vi.mock("@tauri-apps/api/core", () => ({ invoke }));

const URL = "https://www.googleapis.com/drive/v3/files";

describe("driveFetch", () => {
  // In braces: Vitest would call a returned function (the mock) as a cleanup.
  beforeEach(() => {
    invoke.mockReset();
  });

  it("reads an empty 204 (a delete's reply)", async () => {
    invoke.mockResolvedValue({ status: 204, headers: [], body: "" });

    expect((await driveFetch(URL, { method: "DELETE" })).status).toBe(204);
  });

  it("hands over the headers and the body", async () => {
    invoke.mockResolvedValue({
      status: 200,
      headers: [
        ["location", "https://www.googleapis.com/session"],
        ["date", "Wed, 30 Dec 2026 10:00:00 GMT"],
      ],
      body: "ورقة",
    });

    const res = await driveFetch(URL);

    expect(res.headers.get("Location")).toBe("https://www.googleapis.com/session");

    expect(res.headers.get("Date")).toBe("Wed, 30 Dec 2026 10:00:00 GMT");

    expect(await res.text()).toBe("ورقة");
  });

  it("tells a timeout from a lost network", async () => {
    invoke.mockRejectedValue("timeout");

    await expect(driveFetch(URL)).rejects.toBeInstanceOf(TimedOut);

    invoke.mockRejectedValue("connection reset");

    const lost: unknown = await driveFetch(URL).catch((e: unknown) => e);

    expect(lost).not.toBeInstanceOf(TimedOut);

    expect(lost).toEqual(new Error("connection reset"));
  });

  it("passes the request on", async () => {
    invoke.mockResolvedValue({ status: 200, headers: [], body: "{}" });

    await driveFetch(URL, { method: "PATCH", headers: { Authorization: "Bearer t" }, body: "{}" });

    expect(invoke).toHaveBeenLastCalledWith("drive_fetch", {
      method: "PATCH",
      url: URL,
      headers: [["authorization", "Bearer t"]],
      body: "{}",
    });

    await driveFetch(URL);

    expect(invoke).toHaveBeenLastCalledWith("drive_fetch", { method: "GET", url: URL, headers: [], body: null });
  });
});
