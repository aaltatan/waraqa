import { z } from "zod";
import { Offline, RetryLater, TimedOut, type CloudFile, type Transport } from "./transport";

const API = "https://www.googleapis.com/drive/v3/files";

const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";

const CHANGES = "https://www.googleapis.com/drive/v3/changes";

const DriveFile = z.object({ id: z.string(), name: z.string(), modifiedTime: z.string() });

const FileList = z.object({
  files: z.array(DriveFile),
  nextPageToken: z.string().optional(),
});

const StartPageToken = z.object({ startPageToken: z.string() });

const ChangeList = z.object({
  changes: z.array(
    z.object({
      fileId: z.string(),
      removed: z.boolean().optional(),
      file: DriveFile.extend({ trashed: z.boolean().optional() }).optional(),
    }),
  ),
  nextPageToken: z.string().optional(),
  newStartPageToken: z.string().optional(),
});

const Created = z.object({ id: z.string() });

const GeneratedIds = z.object({ ids: z.array(z.string()) });

/** File ids reserved at a time, and how few may be left before asking for more. */
const RESERVE = 100;

const RESERVE_BELOW = 10;

/** Drive takes up to 5 MB in one simple or multipart upload; above this, use a resumable upload. */
const SIMPLE_MAX_BYTES = 4_000_000;

const bytes = (s: string) => new TextEncoder().encode(s).length;

const RETRY_MS = 1_000;

export type GoogleDriveOptions = {
  fetch: typeof globalThis.fetch;
  /** A valid access token; `force` asks for a fresh one after a 401. */
  token: (force: boolean) => Promise<string>;
  /** Called with server time minus device time (ms), from each response's Date header. */
  onSkew?: (ms: number) => void;
};

/** Drive query strings quote with '...': escape backslashes and quotes. */
const quote = (s: string) => `'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;

/**
 * The app's hidden folder in the user's Google Drive (`appDataFolder`, only this app can see it).
 * Drive addresses files by id, not path, so every file sits directly in the folder and its name is
 * the whole relative path (`log/<device>/<seq>.json`); "folders" are name prefixes.
 */
export function googleDriveTransport({ fetch, token, onSkew }: GoogleDriveOptions): Transport {
  /** `repeatable`: sending the request twice does no harm, as with reads. */
  async function call(
    url: string,
    init: RequestInit = {},
    repeatable = ["GET", "DELETE", undefined].includes(init.method),
    retried = false,
  ): Promise<Response> {
    const authorization = `Bearer ${await token(retried)}`;

    // shortcut: a big upload that fails starts over; send it in chunks if connections often drop midway.
    const send = () => fetch(url, { ...init, headers: { ...init.headers, Authorization: authorization } });

    let res: Response;

    try {
      res = await send().catch(async (e: unknown) => {
        // Phones drop connections often (waking up, switching Wi-Fi/mobile): try once more, unless it's an
        // upload without a reserved id, as the first one may have landed.
        if (e instanceof TimedOut || !repeatable) {
          throw e;
        }

        await new Promise((resolve) => setTimeout(resolve, RETRY_MS));

        return send();
      });
    } catch (e) {
      throw e instanceof TimedOut ? e : new Offline(e);
    }

    const date = res.headers.get("Date");

    if (date && onSkew) {
      onSkew(Date.parse(date) - Date.now());
    }

    if (res.status === 401 && !retried) {
      return call(url, init, repeatable, true);
    }

    // Drive reports throttling as 429, or as 403 with a rate-limit reason.
    if (
      res.status === 429 ||
      res.status === 503 ||
      (res.status === 403 && /rateLimitExceeded/.test(await res.clone().text()))
    ) {
      throw new RetryLater(Number(res.headers.get("Retry-After")) || 30);
    }

    return res;
  }

  async function ok(res: Response, what: string) {
    if (!res.ok) {
      // Drive's reply goes to the log (cause), not on screen: it's long JSON with URLs.
      throw new Error(`Google Drive ${what} failed: HTTP ${res.status}`, { cause: await res.text() });
    }

    return res;
  }

  /** Files in the app folder matching the query (all files without one), oldest first. */
  async function find(q?: string) {
    const files: z.infer<typeof FileList>["files"] = [];

    let pageToken: string | undefined;

    do {
      const params = new URLSearchParams({
        spaces: "appDataFolder",
        fields: "nextPageToken,files(id,name,modifiedTime)",
        pageSize: "1000",
        orderBy: "createdTime",
      });

      if (q) {
        params.set("q", q);
      }

      if (pageToken) {
        params.set("pageToken", pageToken);
      }

      const page = FileList.parse(await (await ok(await call(`${API}?${params}`), "list")).json());

      files.push(...page.files);

      pageToken = page.nextPageToken;
    } while (pageToken);

    return files;
  }

  /** The folder as of `pageToken`, by file id in creation order; null until the first full listing. */
  let folder: Map<string, CloudFile> | null = null;

  let pageToken: string | null = null;

  const toCloudFile = (f: z.infer<typeof DriveFile>): CloudFile => ({
    id: f.id,
    path: f.name,
    modifiedAt: Date.parse(f.modifiedTime),
  });

  /** Applies Drive's changes since `token` to `files`; false when Drive no longer knows the token. */
  async function applyChanges(files: Map<string, CloudFile>, token: string) {
    let next = token;

    for (;;) {
      const params = new URLSearchParams({
        pageToken: next,
        spaces: "appDataFolder",
        pageSize: "1000",
        fields: "newStartPageToken,nextPageToken,changes(fileId,removed,file(id,name,modifiedTime,trashed))",
      });

      const res = await call(`${CHANGES}?${params}`);

      if (res.status === 400 || res.status === 410) {
        return false;
      }

      const page = ChangeList.parse(await (await ok(res, "list")).json());

      // Replaying a page after a failed round is harmless: each change is the file's latest state.
      for (const change of page.changes) {
        if (change.removed || !change.file || change.file.trashed) {
          files.delete(change.fileId);
        } else {
          // A known id keeps its place and a new file goes last, so the map stays in creation order.
          files.set(change.fileId, toCloudFile(change.file));
        }
      }

      if (page.newStartPageToken) {
        pageToken = page.newStartPageToken;

        return true;
      }

      if (!page.nextPageToken) {
        throw new Error("Google Drive list failed: no page token");
      }

      next = page.nextPageToken;
    }
  }

  const byName = (path: string) => find(`name = ${quote(path)} and trashed = false`);

  /**
   * Bigger bodies (a snapshot of many notes) go up as a resumable upload: start a session, then send
   * the whole body to it in one PUT. `target` is the file to overwrite, or null to create one.
   */
  async function resumable(target: string | null, path: string, body: string): Promise<CloudFile> {
    const start = await ok(
      await call(target ? `${UPLOAD}/${target}?uploadType=resumable` : `${UPLOAD}?uploadType=resumable`, {
        method: target ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": "application/json" },
        body: target ? "{}" : JSON.stringify({ name: path, parents: ["appDataFolder"] }),
      }),
      "upload",
    );

    const session = start.headers.get("Location");

    if (!session) {
      throw new Error("Google Drive upload failed: no upload session");
    }

    const res = await call(session, { method: "PUT", headers: { "Content-Type": "application/json" }, body });

    return written(path, await ok(res, "upload"));
  }

  /** The file an upload answered with. Its time is this device's: only compared with other own writes. */
  async function written(path: string, res: Response): Promise<CloudFile> {
    return { id: Created.parse(await res.json()).id, path, modifiedAt: Date.now() };
  }

  /** File ids reserved from Drive for coming uploads. */
  let ids: string[] = [];

  /** Drive turned a reserved id down: do without them until the app restarts. */
  let refused = false;

  /** The path of this run's last create if it went through (the next number is then free), else null. */
  let created: string | null = null;

  /** Creates whose outcome isn't known: path → the id they were sent with. */
  const tied = new Map<string, string>();

  /**
   * Creates a file under a reserved id: Drive never makes a second file with it, so a dropped connection
   * can be tried again. "exists" if an earlier create with this id had landed after all: that file may
   * hold another body.
   */
  async function createAs(id: string, path: string, body: string): Promise<CloudFile | "exists"> {
    const before = tied.has(path);

    tied.set(path, id);

    const res = await multipart({ id, name: path, parents: ["appDataFolder"] }, body, true);

    // A 409 means a file with this id exists: make sure, as this batch won't be sent again.
    const landed = res.status === 409 && (await call(`${API}/${id}?fields=id`)).ok;

    // Drive doesn't take this id: go on without reserved ones, or every round would fail on it again.
    if (!landed && res.status >= 400 && res.status < 500) {
      refused = true;

      ids = [];

      tied.delete(path);
    }

    const file = landed ? { id, path, modifiedAt: Date.now() } : await written(path, await ok(res, "upload"));

    tied.delete(path);

    return landed && before ? "exists" : file;
  }

  /** One request holding the metadata and the body. */
  function multipart(metadata: { id?: string; name: string; parents: string[] }, body: string, repeatable = false) {
    const boundary = `waraqa${crypto.randomUUID()}`;

    const init = {
      method: "POST",
      headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
      body:
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
        `--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`,
    };

    return call(`${UPLOAD}?uploadType=multipart&fields=id`, init, repeatable);
  }

  async function upload(path: string, body: string): Promise<CloudFile> {
    if (bytes(body) > SIMPLE_MAX_BYTES) {
      return resumable(null, path, body);
    }

    const res = await multipart({ name: path, parents: ["appDataFolder"] }, body);

    return written(path, await ok(res, "upload"));
  }

  async function replace(id: string, path: string, body: string): Promise<CloudFile> {
    if (bytes(body) > SIMPLE_MAX_BYTES) {
      return resumable(id, path, body);
    }

    const res = await call(`${UPLOAD}/${id}?uploadType=media&fields=id`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body,
    });

    return written(path, await ok(res, "upload"));
  }

  return {
    async list() {
      // The engine needs the whole folder once per round (Drive can't query by name prefix). The first
      // call lists it in full; later calls ask Drive's changes feed what changed since, so a quiet round
      // is one small request. Oldest first, so of two files with one name the newer wins.
      if (folder && pageToken && !(await applyChanges(folder, pageToken))) {
        folder = null;
      }

      if (!folder || !pageToken) {
        // The token comes first, so a change made during the listing shows up again next round.
        const start = StartPageToken.parse(
          await (await ok(await call(`${CHANGES}/startPageToken?spaces=appDataFolder`), "list")).json(),
        ).startPageToken;

        folder = new Map((await find("trashed = false")).map((f) => [f.id, toCloudFile(f)]));

        pageToken = start;
      }

      return [...folder.values()];
    },

    async read(id) {
      const res = await call(`${API}/${id}?alt=media`);

      if (res.status === 404) {
        return null;
      }

      return (await ok(res, "read")).text();
    },

    async create(path, body) {
      // An id from a create that failed is used again: if that one landed after all, Drive says so.
      const id = bytes(body) > SIMPLE_MAX_BYTES ? undefined : (tied.get(path) ?? ids[0]);

      const free = created !== null && created !== path && !tied.has(path);

      // Drive allows two files with one name, so check first, unless an upload just went through: only
      // this device writes its files, so the next name is free.
      if ((!free || !id) && (await byName(path)).length > 0) {
        tied.delete(path);

        return "exists";
      }

      created = null;

      ids = ids.filter((other) => other !== id);

      const file = await (id ? createAs(id, path, body) : upload(path, body));

      created = file === "exists" ? null : path;

      return file;
    },

    async prepare() {
      if (refused || ids.length >= RESERVE_BELOW) {
        return;
      }

      const params = new URLSearchParams({ space: "appDataFolder", count: String(RESERVE), fields: "ids" });

      const res = await ok(await call(`${API}/generateIds?${params}`), "reserve");

      ids.push(...GeneratedIds.parse(await res.json()).ids);
    },

    async put(path, body, id) {
      // Not in the listing: look the name up anyway, so a lost reply can't leave two copies.
      const target = id ?? (await byName(path))[0]?.id;

      return target ? replace(target, path, body) : upload(path, body);
    },

    async remove(id) {
      const res = await call(`${API}/${id}`, { method: "DELETE" });

      if (res.status !== 404) {
        await ok(res, "delete");
      }
    },
  };
}
