import { describe, expect, it, vi } from "vitest";
import { googleDriveTransport } from "./gdrive";
import { nextDelay, Offline, RetryLater } from "./transport";

const MODIFIED = "2026-12-01T10:00:00.000Z";

/** Just enough of the Drive v3 API for the transport: files by id, names may repeat. */
function fakeDrive() {
  const files = new Map<string, { name: string; body: string }>();

  let next = 0;

  const sessions = new Map<string, { name: string } | { id: string }>();

  const state = {
    calls: [] as string[],
    expireOnce: false,
    throttle: false,
    hang: false,
    drops: 0,
    dropWrites: false,
    pageSize: 0,
    failWith: 0,
    /** Status for every changes-feed page token, as Drive answers a token it no longer knows. */
    tokenFails: 0,
  };

  /** The changes feed: one file id per write or delete; a page token is an index into it. */
  const changes: string[] = [];

  const touch = (fileId: string) => changes.push(fileId);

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

    if (state.failWith) {
      return json({ error: { message: "Backend Error at https://www.googleapis.com/..." } }, state.failWith);
    }

    if (state.throttle) {
      return new Response("", { status: 429, headers: { "Retry-After": "7" } });
    }

    if (state.expireOnce && auth === "Bearer old") {
      return new Response("", { status: 401 });
    }

    const id = url.pathname.split("/").at(-1) ?? "";

    if (url.pathname === "/drive/v3/changes/startPageToken") {
      return json({ startPageToken: String(changes.length) });
    }

    if (url.pathname === "/drive/v3/changes") {
      if (state.tokenFails) {
        return json({ error: { message: "Invalid page token" } }, state.tokenFails);
      }

      const from = Number(url.searchParams.get("pageToken"));

      const to = state.pageSize ? Math.min(from + state.pageSize, changes.length) : changes.length;

      const page = changes.slice(from, to).map((fileId) => {
        const file = files.get(fileId);

        return file
          ? { fileId, file: { id: fileId, name: file.name, modifiedTime: MODIFIED } }
          : { fileId, removed: true };
      });

      return json({
        changes: page,
        ...(to < changes.length ? { nextPageToken: String(to) } : { newStartPageToken: String(to) }),
      });
    }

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

      touch(fileId);

      return json({ id: fileId });
    }

    if (url.pathname.startsWith("/upload/") && method === "POST") {
      const parts = String(init.body).split(/--waraqa[^\r]*\r\n/);

      const meta = JSON.parse(parts[1].split("\r\n\r\n")[1].trim()) as { name: string };

      const body = parts[2].split("\r\n\r\n")[1].replace(/\r\n--waraqa.*--$/s, "");

      const newId = `f${++next}`;

      files.set(newId, { name: meta.name, body });

      touch(newId);

      return json({ id: newId });
    }

    if (url.pathname.startsWith("/upload/") && method === "PATCH") {
      const file = files.get(id);

      if (!file) {
        return json({}, 404);
      }

      file.body = String(init.body);

      touch(id);

      return json({ id });
    }

    if (method === "DELETE") {
      if (!files.delete(id)) {
        return json({}, 404);
      }

      touch(id);

      return new Response(null, { status: 204 });
    }

    if (url.searchParams.get("alt") === "media") {
      const file = files.get(id);

      return file ? new Response(file.body) : json({}, 404);
    }

    // List: only "trashed = false" and "name = '…' and trashed = false" are used. Pages of
    // `state.pageSize` when set; the page token is the offset.
    const match = /^name = '((?:[^'\\]|\\.)*)'/.exec(url.searchParams.get("q") ?? "");

    const name = match?.[1].replace(/\\(.)/g, "$1");

    const found = [...files]
      .filter(([, f]) => name === undefined || f.name === name)
      .map(([fid, f]) => ({ id: fid, name: f.name, modifiedTime: MODIFIED }));

    const from = Number(url.searchParams.get("pageToken") ?? 0);

    const to = state.pageSize ? from + state.pageSize : found.length;

    return json({ files: found.slice(from, to), ...(to < found.length ? { nextPageToken: String(to) } : {}) });
  };

  /** Another device's write or delete, straight into the fake folder. */
  const other = {
    write: (fileId: string, name: string) => {
      files.set(fileId, { name, body: "" });

      touch(fileId);
    },
    remove: (fileId: string) => {
      files.delete(fileId);

      touch(fileId);
    },
  };

  return { files, state, other, fetch: fetch as typeof globalThis.fetch };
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

/** A connection that takes `ms` to send the request, unless it's aborted first. */
const wait = (ms: number, signal?: AbortSignal | null) =>
  new Promise<void>((resolve, reject) => {
    setTimeout(resolve, ms);

    signal?.addEventListener("abort", () => reject(signal.reason as Error));
  });

describe("slow connections", () => {
  it("gives a big upload the time it needs", async () => {
    vi.useFakeTimers();

    try {
      const body = "x".repeat(8_000_000);

      const drive = googleDriveTransport({
        token: () => Promise.resolve("t"),
        // 1 Mbit/s: 64 s for the body.
        fetch: async (_url, init) => {
          await wait(typeof init?.body === "string" ? init.body.length / 125 : 0, init?.signal);

          return new Response('{"id":"f1"}', { headers: { Location: "https://www.googleapis.com/session" } });
        },
      });

      const sent = drive.put("snapshots/a.json", body, "f1");

      await vi.advanceTimersByTimeAsync(70_000);

      expect((await sent).id).toBe("f1");
    } finally {
      vi.useRealTimers();
    }
  });

  /** A download sending one chunk every `every` ms, `chunks` times, then nothing more or the end. */
  const download = (every: number, chunks: number, ends: boolean) =>
    googleDriveTransport({
      token: () => Promise.resolve("t"),
      fetch: (_url, init) => {
        let sent = 0;

        const body = new ReadableStream<Uint8Array>({
          async pull(controller) {
            if (sent === chunks && ends) {
              controller.close();

              return;
            }

            await wait(sent === chunks ? 1e9 : every, init?.signal);

            sent++;

            controller.enqueue(new TextEncoder().encode("x"));
          },
        });

        return Promise.resolve(new Response(body));
      },
    });

  it("keeps a slow download going while data still arrives", async () => {
    vi.useFakeTimers();

    try {
      const text = download(30_000, 5, true).read("f1");

      await vi.advanceTimersByTimeAsync(200_000);

      expect(await text).toBe("xxxxx");
    } finally {
      vi.useRealTimers();
    }
  });

  it("gives up on a download that stalls halfway", async () => {
    vi.useFakeTimers();

    try {
      const failed = expect(download(1_000, 2, false).read("f1")).rejects.toThrow("did not answer in time");

      await vi.advanceTimersByTimeAsync(100_000);

      await failed;
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("googleDriveTransport", () => {
  it("sends bodies over Drive's 5 MB multipart limit as a resumable upload", async () => {
    const { drive, transport } = setup();

    const big = (c: string) => JSON.stringify({ data: c.repeat(6_000_000) });

    const first = await transport.put("snapshots/dev1.json", big("a"));

    const second = await transport.put("snapshots/dev1.json", big("b"), first.id);

    expect(second.id).toBe(first.id);

    expect(await transport.read(first.id)).toBe(big("b"));

    expect(drive.files.size).toBe(1);

    expect(drive.state.calls.filter((c) => c.startsWith("PUT")).length).toBe(2);
  });

  it("lists the folder with ids and times, then reads, overwrites and removes files by id", async () => {
    const { drive, transport } = setup();

    const log = await transport.create("log/dev1/0000000001.json", '{"a":1}');

    expect(await transport.create("log/dev1/0000000001.json", '{"a":2}')).toBe("exists");

    const status = await transport.put("devices/dev1.json", '{"v":1}');

    expect(log).not.toBe("exists");

    expect(await transport.list()).toEqual([
      { id: log !== "exists" ? log.id : "", path: "log/dev1/0000000001.json", modifiedAt: Date.parse(MODIFIED) },
      { id: status.id, path: "devices/dev1.json", modifiedAt: Date.parse(MODIFIED) },
    ]);

    // By id: one request, no name lookup.
    drive.state.calls = [];

    await transport.put("devices/dev1.json", '{"v":2}', status.id);

    expect(await transport.read(status.id)).toBe('{"v":2}');

    expect(drive.state.calls).toEqual([
      `PATCH /upload/drive/v3/files/${status.id}`,
      `GET /drive/v3/files/${status.id}`,
    ]);

    await transport.remove(status.id);

    await transport.remove(status.id);

    expect(await transport.read(status.id)).toBeNull();

    expect((await transport.list()).map((f) => f.path)).toEqual(["log/dev1/0000000001.json"]);
  });

  it("overwrites a file it wasn't given an id for, rather than making a second copy", async () => {
    const { drive, transport } = setup();

    await transport.put("odd/it's.json", "x");

    const file = await transport.put("odd/it's.json", "y");

    expect(drive.files.size).toBe(1);

    expect(await transport.read(file.id)).toBe("y");
  });

  it("reads every page of a long listing", async () => {
    const { drive, transport } = setup();

    for (let i = 1; i <= 5; i++) {
      drive.files.set(`x${i}`, { name: `log/a/${i}.json`, body: "" });
    }

    drive.state.pageSize = 2;

    expect((await transport.list()).map((f) => f.id)).toEqual(["x1", "x2", "x3", "x4", "x5"]);
  });

  it("lists in full once, then asks only the changes feed: one request for a quiet round", async () => {
    const { drive, transport } = setup();

    drive.other.write("x1", "log/a/1.json");

    expect((await transport.list()).map((f) => f.id)).toEqual(["x1"]);

    expect(drive.state.calls).toEqual(["GET /drive/v3/changes/startPageToken", "GET /drive/v3/files"]);

    drive.state.calls = [];

    expect((await transport.list()).map((f) => f.id)).toEqual(["x1"]);

    expect(drive.state.calls).toEqual(["GET /drive/v3/changes"]);
  });

  it("adds new files last and drops removed ones, over several pages of changes", async () => {
    const { drive, transport } = setup();

    drive.other.write("x1", "log/a/1.json");

    drive.other.write("x2", "log/a/2.json");

    await transport.list();

    drive.other.write("x3", "log/a/3.json");

    drive.other.remove("x1");

    drive.other.write("x2", "log/a/2.json");

    const own = await transport.put("devices/me.json", "{}");

    drive.state.pageSize = 1;

    drive.state.calls = [];

    expect((await transport.list()).map((f) => f.id)).toEqual(["x2", "x3", own.id]);

    expect(drive.state.calls).toEqual(Array(4).fill("GET /drive/v3/changes"));
  });

  it("lists in full again when Drive no longer knows the page token", async () => {
    const { drive, transport } = setup();

    await transport.list();

    drive.other.write("x1", "log/a/1.json");

    drive.state.tokenFails = 410;

    drive.state.calls = [];

    expect((await transport.list()).map((f) => f.id)).toEqual(["x1"]);

    expect(drive.state.calls).toEqual([
      "GET /drive/v3/changes",
      "GET /drive/v3/changes/startPageToken",
      "GET /drive/v3/files",
    ]);
  });

  it("gets a fresh token once after a 401", async () => {
    const { drive, transport } = setup();

    drive.state.expireOnce = true;

    expect(await transport.list()).toEqual([]);
  });

  it("keeps Drive's reply out of the error message, for the log only", async () => {
    const { drive, transport } = setup();

    drive.state.failWith = 500;

    await expect(transport.list()).rejects.toMatchObject({
      message: "Google Drive list failed: HTTP 500",
      cause: expect.stringContaining("Backend Error") as unknown,
    });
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

      const list = transport.list();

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

      const list = transport.list();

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
