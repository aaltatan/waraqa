/** One file in the app folder: its storage id, its relative path, when it last changed (epoch ms). */
export type CloudFile = { id: string; path: string; modifiedAt: number };

/**
 * Cloud storage as the sync engine sees it: plain files under the app folder, with relative paths
 * (`log/<device>/<seq>.json`). The engine lists the folder once per round and then reads, replaces
 * and deletes files by id, so a quiet round costs one request. Google Drive (gdrive.ts) is the
 * implementation; OneDrive was the first one and can come back from Git history (ADR 0014).
 */
export interface Transport {
  /** Every file in the app folder. */
  list(): Promise<CloudFile[]>;
  /** A file's text, or null if it's gone. */
  read(id: string): Promise<string | null>;
  /**
   * Creates a new file, never overwriting: "exists" if storage already has the path (an earlier
   * upload whose reply was lost may have landed after the listing, so this asks storage itself).
   */
  create(path: string, body: string): Promise<CloudFile | "exists">;
  /** Replaces file `id` (only ever one this device owns); creates the file if there's no id or it's gone. */
  put(path: string, body: string, id?: string): Promise<CloudFile>;
  /** Deletes a file; fine if it's already gone. */
  remove(id: string): Promise<void>;
  /** Gets ready for the next uploads. The engine calls it when no edit is waiting. */
  prepare?(): Promise<void>;
}

/** Thrown when storage asks us to slow down (HTTP 429/503); the caller waits `seconds`. */
export class RetryLater extends Error {
  constructor(readonly seconds: number) {
    super(`Retry after ${seconds} s`);
  }
}

/** Storage couldn't be reached (no network, DNS, dropped connection); `cause` has the details for the log. */
export class Offline extends Error {
  constructor(cause: unknown) {
    super("offline", { cause });
  }
}

/** Storage stopped answering, or a transfer stopped moving (the time limits live in drive.rs). */
export class TimedOut extends Error {
  constructor() {
    super("Google Drive did not answer in time");
  }
}

/** The wait after a first failed round; it doubles from there. */
const FIRST_RETRY_MS = 3_000;

const MAX_BACKOFF_MS = 5 * 60_000;

/** How long to wait after the `failures`-th failed round in a row: Drive's Retry-After, else exponential, at most 5 min. */
export function nextDelay(e: unknown, failures: number): number {
  return Math.min(e instanceof RetryLater ? e.seconds * 1000 : FIRST_RETRY_MS * 2 ** (failures - 1), MAX_BACKOFF_MS);
}

/** While edits flow, on this device or another, checks run this often… */
const BUSY_POLL_MS = 3_000;

/** …until this long after the last edit. */
const BUSY_MS = 2 * 60_000;

/** Whoever chose a longer interval than this is saving data, so it stays as it is. */
const SAVING_DATA_MS = 60_000;

/** How long until the next check: the chosen interval, or sooner while edits are flowing. */
export function pollDelay(intervalMs: number, sinceActivityMs: number): number {
  return sinceActivityMs < BUSY_MS && intervalMs <= SAVING_DATA_MS ? Math.min(BUSY_POLL_MS, intervalMs) : intervalMs;
}

/** In-memory storage, for tests: a file's id is its path. `now` stamps `modifiedAt`. */
export function memoryTransport(
  files = new Map<string, string>(),
  now: () => number = Date.now,
): Transport & { files: Map<string, string> } {
  const modified = new Map<string, number>();

  let last = 0;

  const write = (path: string, body: string): CloudFile => {
    // Every write gets a later time, as on Drive (its times have ms precision), even if the clock didn't move.
    last = Math.max(now(), last + 1);

    files.set(path, body);

    modified.set(path, last);

    return { id: path, path, modifiedAt: last };
  };

  return {
    files,
    list: async () => [...files.keys()].map((path) => ({ id: path, path, modifiedAt: modified.get(path) ?? 0 })),
    read: async (id) => files.get(id) ?? null,
    create: async (path, body) => (files.has(path) ? "exists" : write(path, body)),
    put: async (path, body) => write(path, body),
    remove: async (id) => void files.delete(id),
  };
}
