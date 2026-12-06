import { describe, expect, it, vi } from "vitest";
import { googleDriveTransport } from "./gdrive";
import { nextDelay, Offline, RetryLater } from "./transport";

/** Just enough of the Drive v3 API for the transport: files by id, names may repeat. */
function fakeDrive() {
  const files = new Map<string, { name: string; body: string }>();

  let next = 0;

  const sessions = new Map<string, { name: string } | { id: string }>();

  const state = { calls: [] as string[], expireOnce: false, throttle: false, hang: false, drops: 0, dropWrites: false };

  const json = (value: unknown, status = 200) =>
    new Response(JSON.stringify(value), { status, headers: { Date: new Date().toUTCString() } });

  const fetch = async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(String(input));

    const method = init.method ?? "GET";

    const auth = new Headers(init.headers).get("Authorization");

    state.calls.push(`${method} ${url.pathname}`);

    // A connection that never answers: only the caller's abort signal ends it.
    if (state.hang) {
      return new Promise<Response>((_, reject) =>
        init.signal?.addEventListener("abort", () => reject(init.signal?.reason as Error)),
      );
    }

    // The next `drops` requests fail like a lost network does in Tauri's fetch.
    if (state.drops > 0 || (state.dropWrites && method !== "GET")) {
      state.drops = Math.max(0, state.drops - 1);

      throw new Error(`error sending request for url (${url.href})`);
    }

    if (state.throttle) {
      return new Response("", { status: 429, headers: { "Retry-After": "7" } });
    }

    if (state.expireOnce && auth === "Bearer old") {
      return new Response("", { status: 401 });
    }

    const id = url.pathname.split("/").at(-1) ?? "";

    // Resumable: the first request opens a session (Location header), a PUT to it sends the body.
    if (url.searchParams.get("uploadType") === "resumable" && method !== "PUT") {
      const session = `s${++next}`;

      sessions.set(
        session,
        method === "POST" ? { name: (JSON.parse(String(init.body)) as { name: string }).name } : { id },
      );

      return new Response(null, {
        status: 200,
        headers: {
          Location: `https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=${session}`,
        },
      });
    }

    if (method === "PUT") {
      const target = sessions.get(url.searchParams.get("upload_id") ?? "");

      if (!target) {
        return json({}, 404);
      }

      const fileId = "id" in target ? target.id : `f${++next}`;

      files.set(fileId, {
        name: "id" in target ? (files.get(fileId)?.name ?? "") : target.name,
        body: String(init.body),
      });

      return json({ id: fileId });
    }

    if (url.pathname.startsWith("/upload/") && method === "POST") {
      const parts = String(init.body).split(/--waraqa[^\r]*\r\n/);

      const meta = JSON.parse(parts[1].split("\r\n\r\n")[1].trim()) as { name: string };

      const body = parts[2].split("\r\n\r\n")[1].replace(/\r\n--waraqa.*--$/s, "");

      const newId = `f${++next}`;

      files.set(newId, { name: meta.name, body });

      return json({ id: newId });
    }

    if (url.pathname.startsWith("/upload/") && method === "PATCH") {
      const file = files.get(id);

      if (!file) {
        return json({}, 404);
      }

      file.body = String(init.body);

      return json({ id });
    }

    if (method === "DELETE") {
      return files.delete(id) ? new Response(null, { status: 204 }) : json({}, 404);
    }

    if (url.searchParams.get("alt") === "media") {
      const file = files.get(id);

      return file ? new Response(file.body) : json({}, 404);
    }

    // List: only "trashed = false" and "name = '…' and trashed = false" are used.
    const match = /^name = '((?:[^'\\]|\\.)*)'/.exec(url.searchParams.get("q") ?? "");

    const name = match?.[1].replace(/\\(.)/g, "$1");

    const found = [...files]
      .filter(([, f]) => name === undefined || f.name === name)
      .map(([fid, f]) => ({ id: fid, name: f.name }));

    return json({ files: found });
  };

  return { files, state, fetch: fetch as typeof globalThis.fetch };
}

const setup = () => {
  const drive = fakeDrive();

  let current = "old";

  const transport = googleDriveTransport({
    fetch: drive.fetch,
    token: async (force) => {
      if (force) {
        current = "new";
      }

      return current;
    },
  });

  return { drive, transport };
};

describe("googleDriveTransport", () => {
  it("sends bodies over Drive's 5 MB multipart limit as a resumable upload", async () => {
    const { drive, transport } = setup();

    const big = (c: string) => JSON.stringify({ data: c.repeat(6_000_000) });

    await transport.put("snapshots/dev1.json", big("a"));

    await transport.put("snapshots/dev1.json", big("b"));

    expect(await transport.read("snapshots/dev1.json")).toBe(big("b"));

    expect(drive.files.size).toBe(1);

    expect(drive.state.calls.filter((c) => c.startsWith("PUT")).length).toBe(2);
  });

  it("creates, reads, lists, overwrites and removes files by path", async () => {
    const { transport } = setup();

    expect(await transport.create("log/dev1/0000000001.json", '{"a":1}')).toBe("created");

    expect(await transport.create("log/dev1/0000000001.json", '{"a":2}')).toBe("exists");

    await transport.create("log/dev2/0000000001.json", "{}");

    await transport.put("devices/dev1.json", '{"v":1}');

    await transport.put("devices/dev1.json", '{"v":2}');

    expect(await transport.read("log/dev1/0000000001.json")).toBe('{"a":1}');

    expect(await transport.read("devices/dev1.json")).toBe('{"v":2}');

    expect(await transport.read("snapshots/none.json")).toBeNull();

    expect((await transport.list("log")).sort()).toEqual(["dev1", "dev2"]);

    expect(await transport.list("log/dev1")).toEqual(["0000000001.json"]);

    expect(await transport.list("nothing")).toEqual([]);

    await transport.remove("log/dev1/0000000001.json");

    await transport.remove("log/dev1/0000000001.json");

    expect(await transport.list("log")).toEqual(["dev2"]);
  });

  it("handles quotes in names", async () => {
    const { transport } = setup();

    await transport.put("odd/it's.json", "x");

    expect(await transport.read("odd/it's.json")).toBe("x");
  });

  it("removes every copy of a name", async () => {
    const { drive, transport } = setup();

    drive.files.set("x1", { name: "log/a/1.json", body: "1" });

    drive.files.set("x2", { name: "log/a/1.json", body: "1" });

    await transport.remove("log/a/1.json");

    expect(drive.files.size).toBe(0);
  });

  it("gets a fresh token once after a 401", async () => {
    const { drive, transport } = setup();

    drive.state.expireOnce = true;

    expect(await transport.list("log")).toEqual([]);
  });

  it("asks the caller to wait when throttled", async () => {
    const { drive, transport } = setup();

    drive.state.throttle = true;

    await expect(transport.read("a.json")).rejects.toEqual(new RetryLater(7));
  });

  it("tries a read again once after a dropped connection", async () => {
    vi.useFakeTimers();

    try {
      const { drive, transport } = setup();

      drive.state.drops = 1;

      const list = transport.list("log");

      await vi.advanceTimersByTimeAsync(1_000);

      expect(await list).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("reports a lost network as Offline, without the request URL", async () => {
    vi.useFakeTimers();

    try {
      const { drive, transport } = setup();

      drive.state.drops = 2;

      const list = transport.list("log");

      const failed = expect(list).rejects.toBeInstanceOf(Offline);

      await vi.advanceTimersByTimeAsync(1_000);

      await failed;

      await expect(list).rejects.toThrow(/^offline$/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("doesn't repeat an upload whose connection dropped", async () => {
    const { drive, transport } = setup();

    drive.state.dropWrites = true;

    await expect(transport.create("log/dev1/0000000001.json", "{}")).rejects.toBeInstanceOf(Offline);

    expect(drive.state.calls.filter((c) => !c.startsWith("GET")).length).toBe(1);
  });

  it("gives up on a connection that never answers", async () => {
    vi.useFakeTimers();

    try {
      const { drive, transport } = setup();

      drive.state.hang = true;

      const read = transport.read("a.json");

      const failed = expect(read).rejects.toThrow("did not answer in time");

      await vi.advanceTimersByTimeAsync(60_000);

      await failed;
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("nextDelay", () => {
  it("backs off exponentially to 5 minutes and caps a long Retry-After too", () => {
    expect([1, 2, 3, 4, 5].map((failures) => nextDelay(new Error("offline"), failures) / 1000)).toEqual([
      60, 120, 240, 300, 300,
    ]);

    expect(nextDelay(new RetryLater(7), 1)).toBe(7000);

    expect(nextDelay(new RetryLater(3600), 1)).toBe(300_000);
  });
});
