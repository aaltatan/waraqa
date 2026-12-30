import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { googleDriveTransport } from "./gdrive";
import { nextDelay, Offline, pollDelay, RetryLater, TimedOut } from "./transport";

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
    /** The next creates land, but their reply is lost. */
    loseReplies: 0,
    /** The status Drive turns down creates with that bring their own id; 0 to take them. */
    refuseIds: 0,
    /** Requests from this many on fail like a lost network does; null for never. */
    failAfter: null as number | null,
    /** An upload that lands right after the next name lookup. */
    late: null as { id: string; name: string; body: string } | null,
    /** The id each create brought along, if any. */
    sentIds: [] as (string | undefined)[],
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

    if (method === "POST") {
      state.sentIds.push(/"id":"([^"]+)"/.exec(String(init.body))?.[1]);
    }

    // A connection that never answers: the real fetch gives up after a minute.
    if (state.hang) {
      throw new TimedOut();
    }

    if (state.failAfter !== null && state.failAfter-- <= 0) {
      throw new Error("error sending request");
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

    if (url.pathname === "/drive/v3/files/generateIds") {
      expect(url.searchParams.get("space")).toBe("appDataFolder");

      const count = Number(url.searchParams.get("count"));

      return json({ ids: Array.from({ length: count }, () => `r${++next}`) });
    }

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

      const meta = JSON.parse(parts[1].split("\r\n\r\n")[1].trim()) as { id?: string; name: string };

      if (meta.id && state.refuseIds) {
        return json({ error: { message: "Invalid id" } }, state.refuseIds);
      }

      if (meta.id && files.has(meta.id)) {
        return json({ error: { message: "A file already exists with the provided ID." } }, 409);
      }

      const body = parts[2].split("\r\n\r\n")[1].replace(/\r\n--waraqa.*--$/s, "");

      const newId = meta.id ?? `f${++next}`;

      files.set(newId, { name: meta.name, body });

      touch(newId);

      if (state.loseReplies > 0) {
        state.loseReplies--;

        throw new Error(`error sending request for url (${url.href})`);
      }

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

    // One file's metadata, by id.
    if (method === "GET" && url.pathname !== "/drive/v3/files") {
      return files.has(id) ? json({ id }) : json({}, 404);
    }

    // List: only "trashed = false" and "name = '…' and trashed = false" are used. Pages of
    // `state.pageSize` when set; the page token is the offset.
    const match = /^name = '((?:[^'\\]|\\.)*)'/.exec(url.searchParams.get("q") ?? "");

    const name = match?.[1].replace(/\\(.)/g, "$1");

    const found = [...files]
      .filter(([, f]) => name === undefined || f.name === name)
      .map(([fid, f]) => ({ id: fid, name: f.name, modifiedTime: MODIFIED }));

    if (name !== undefined && state.late) {
      files.set(state.late.id, state.late);

      state.late = null;
    }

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

  it("doesn't try again after a timeout", async () => {
    const { drive, transport } = setup();

    drive.state.hang = true;

    await expect(transport.read("a.json")).rejects.toBeInstanceOf(TimedOut);

    expect(drive.state.calls.length).toBe(1);
  });
});

describe("creating a batch", () => {
  const POST = "POST /upload/drive/v3/files";

  const LOOKUP = "GET /drive/v3/files";

  const path = (seq: number) => `log/dev1/${String(seq).padStart(10, "0")}.json`;

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** With reserved ids and one batch already uploaded, as after the first round of a run. */
  const running = async () => {
    const { drive, transport } = setup();

    await transport.prepare?.();

    await transport.create(path(1), "1");

    drive.state.calls = [];

    return { drive, transport };
  };

  /** Runs a create past the pause before its second try. */
  const settled = async <T>(work: Promise<T>) => {
    const result = work.then(
      (value) => ({ value, error: null }),
      (error: unknown) => ({ value: null, error }),
    );

    await vi.advanceTimersByTimeAsync(1_000);

    return result;
  };

  const bodies = (drive: ReturnType<typeof fakeDrive>, name: string) =>
    [...drive.files.values()].filter((f) => f.name === name).map((f) => f.body);

  it("looks the name up for the first upload of a run", async () => {
    const { drive, transport } = setup();

    await transport.prepare?.();

    drive.state.calls = [];

    await transport.create(path(1), "1");

    expect(drive.state.calls).toEqual([LOOKUP, POST]);
  });

  it("uploads in one request once a batch went through", async () => {
    const { drive, transport } = await running();

    expect(await transport.create(path(2), "2")).toMatchObject({ path: path(2) });

    expect(drive.state.calls).toEqual([POST]);

    expect(bodies(drive, path(2))).toEqual(["2"]);
  });

  it("sends a create once more after a lost reply, without a second copy", async () => {
    const { drive, transport } = await running();

    drive.state.loseReplies = 1;

    const { value } = await settled(transport.create(path(2), "2"));

    expect(value).toMatchObject({ id: drive.state.sentIds.at(-1), path: path(2) });

    // The last request checks that the file is really there.
    expect(drive.state.calls).toEqual([POST, POST, `${LOOKUP}/${drive.state.sentIds.at(-1) ?? ""}`]);

    expect(bodies(drive, path(2))).toEqual(["2"]);
  });

  it("finds an upload that landed although no reply came back", async () => {
    const { drive, transport } = await running();

    drive.state.loseReplies = 1;

    drive.state.failAfter = 1;

    expect((await settled(transport.create(path(2), "2"))).error).toBeInstanceOf(Offline);

    drive.state.failAfter = null;

    drive.state.drops = 0;

    expect((await settled(transport.create(path(2), "2 and more"))).value).toBe("exists");

    expect(bodies(drive, path(2))).toEqual(["2"]);
  });

  it("says exists when the earlier upload lands after the name lookup", async () => {
    const { drive, transport } = await running();

    drive.state.drops = 2;

    expect((await settled(transport.create(path(2), "2"))).error).toBeInstanceOf(Offline);

    drive.state.late = { id: drive.state.sentIds.at(-1) ?? "", name: path(2), body: "2" };

    expect((await settled(transport.create(path(2), "2 and more"))).value).toBe("exists");

    expect(bodies(drive, path(2))).toEqual(["2"]);

    // The next number is looked up again, then uploads are lean again.
    drive.state.calls = [];

    await transport.create(path(3), "2 and more");

    await transport.create(path(4), "4");

    expect(drive.state.calls).toEqual([LOOKUP, POST, POST]);
  });

  it("doesn't try again after a timeout, and looks the name up next time", async () => {
    const { drive, transport } = await running();

    drive.state.hang = true;

    expect((await settled(transport.create(path(2), "2"))).error).toBeInstanceOf(TimedOut);

    expect(drive.state.calls).toEqual([POST]);

    drive.state.hang = false;

    drive.state.calls = [];

    await transport.create(path(2), "2");

    expect(drive.state.calls).toEqual([LOOKUP, POST]);
  });

  it("looks every name up without reserved ids", async () => {
    const { drive, transport } = setup();

    await transport.create(path(1), "1");

    await transport.create(path(2), "2");

    expect(drive.state.calls).toEqual([LOOKUP, POST, LOOKUP, POST]);
  });

  it.each([400, 403, 404, 409])("stops using reserved ids for good once Drive refuses one with %i", async (status) => {
    const { drive, transport } = await running();

    drive.state.refuseIds = status;

    expect((await settled(transport.create(path(2), "2"))).error).toBeInstanceOf(Error);

    // Rounds after it: each gets ready for the next upload at its end.
    for (const seq of [2, 3, 4]) {
      await transport.prepare?.();

      expect((await settled(transport.create(path(seq), String(seq)))).value).toMatchObject({ path: path(seq) });

      expect(bodies(drive, path(seq))).toEqual([String(seq)]);
    }

    expect(drive.state.sentIds.at(-1)).toBeUndefined();
  });

  it("never reuses the number of a batch that went through, even if the engine couldn't save that", async () => {
    const { drive, transport } = await running();

    await transport.create(path(2), "2");

    // Another device may have read batch 2 already, so it would never see this one.
    expect(await transport.create(path(2), "3")).toBe("exists");

    expect(bodies(drive, path(2))).toEqual(["2"]);
  });

  it("reserves ids only when they run low", async () => {
    const { drive, transport } = setup();

    await transport.prepare?.();

    await transport.prepare?.();

    expect(drive.state.calls).toEqual(["GET /drive/v3/files/generateIds"]);
  });
});

describe("pollDelay", () => {
  it("checks every 3 s for 2 minutes after an edit, then at the chosen interval", () => {
    expect(pollDelay(10_000, 0)).toBe(3_000);

    expect(pollDelay(60_000, 119_999)).toBe(3_000);

    expect(pollDelay(10_000, 120_000)).toBe(10_000);

    expect(pollDelay(10_000, Infinity)).toBe(10_000);
  });

  it("leaves an interval over a minute alone", () => {
    expect(pollDelay(300_000, 0)).toBe(300_000);
  });
});

describe("nextDelay", () => {
  it("backs off exponentially to 5 minutes and caps a long Retry-After too", () => {
    expect([1, 2, 3, 4, 7, 8].map((failures) => nextDelay(new Error("offline"), failures) / 1000)).toEqual([
      3, 6, 12, 24, 192, 300,
    ]);

    expect(nextDelay(new RetryLater(7), 1)).toBe(7000);

    expect(nextDelay(new RetryLater(3600), 1)).toBe(300_000);
  });
});
