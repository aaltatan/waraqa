# Lean Sync Rounds Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A small text edit reaches the user's other devices in about 4 s on a 3G line with a 0.5 s round trip, and a dropped connection costs seconds instead of a minute.

**Architecture:** One Rust command sends every Drive request over a shared connection. The Drive transport creates batches in one request with reserved file IDs. The engine uploads before listing, once a round has succeeded. The scheduler waits less and retries sooner.

**Tech Stack:** Tauri 2, Rust (`reqwest` through `tauri-plugin-http`, `tokio` time), TypeScript, Zod, Vitest.

**Spec:** `docs/decisions/0025-lean-sync-rounds.md`

## Global Constraints

- No change to file formats, file names or merge rules. Older app versions keep syncing.
- The only new direct dependency is `tokio` with the `time` feature (approved by the owner).
- `src/sync/` stays pure TypeScript: no Tauri imports.
- TypeScript strict, no `any`; replies from Rust are checked with Zod.
- Blank lines after statements and around blocks, as in the existing code.
- Drive requests go only to `https://www.googleapis.com/`, and only from the `main` window.
- Never log or print an access token.
- Work on branch `feat/lean-sync`, cut from `main` in its own worktree. The spec and this plan are untracked in the main checkout: copy both into the worktree first.
- Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.
- JS commands run in `apps/client`, Rust commands in `apps/client/src-tauri`.

## Review Focus

1. The phone switches from Wi-Fi to mobile data: the next request uses a new connection instead of hanging on the dead one (Task 2).
2. Google refuses a reserved ID: the ID is dropped and the edit still uploads; sync never loops on it (Task 3).
3. The user keeps typing while the upload is on its way: the newer text goes up next round (Task 4).
4. The Drive folder was deleted just before an early upload: everything is uploaded again (Task 4).
5. Drive answers a delete with an empty 204: the reply is read without an error (Task 2).

## Files

| File | Change |
|---|---|
| `apps/client/src-tauri/src/drive.rs` | New: shared client, limits, `drive_fetch` |
| `apps/client/src-tauri/src/lib.rs`, `Cargo.toml`, `capabilities/default.json` | Register it; drop the HTTP plugin's JS side |
| `apps/client/src/features/sync/driveFetch.ts` (+ test) | New: the command as a `fetch` |
| `apps/client/src/sync/transport/transport.ts` | `TimedOut`, `prepare?`, `nextDelay`, `pollDelay` |
| `apps/client/src/sync/transport/gdrive.ts` (+ test) | Reserved IDs, one-request create, safe retry |
| `apps/client/src/sync/engine.ts` (+ test) | Upload first, parallel reads, fewer status writes |
| `apps/client/src/features/sync/sync.ts` | Waits, adapter |
| Docs | See Task 6 |

---

### Task 1: Prove reserved IDs work in the app folder

No code is kept. **Stop and report to the owner if any expectation fails**: Task 3 depends on this one.

- [ ] **Step 1:** Run `pnpm tauri dev`. If the debug build isn't signed in, ask the owner to sign in under Settings → Google Drive sync.

- [ ] **Step 2:** In the manager window's developer tools console, run:

```js
await (async () => {
  const token = await window.__TAURI_INTERNALS__.invoke("auth_token", { force: false });
  const auth = { Authorization: `Bearer ${token}` };
  const api = "https://www.googleapis.com";
  const { ids } = await (await fetch(`${api}/drive/v3/files/generateIds?space=appDataFolder&count=1`, { headers: auth })).json();
  const body = `--b\r\nContent-Type: application/json\r\n\r\n${JSON.stringify({ id: ids[0], name: "test/reserved-id.json", parents: ["appDataFolder"] })}\r\n--b\r\nContent-Type: application/json\r\n\r\n{}\r\n--b--`;
  const create = async () =>
    (await fetch(`${api}/upload/drive/v3/files?uploadType=multipart&fields=id`, { method: "POST", headers: { ...auth, "Content-Type": "multipart/related; boundary=b" }, body })).status;
  const statuses = [await create(), await create()];
  const removed = (await fetch(`${api}/drive/v3/files/${ids[0]}`, { method: "DELETE", headers: auth })).status;
  return { statuses, removed };
})();
```

Expected: `{ statuses: [200, 409], removed: 204 }`

- [ ] **Step 3:** Add one line with the result and date to the spec's "Checks" section. Commit the spec and this plan: `docs: plan lean sync rounds`.

---

### Task 2: One shared connection

**Files:** create `src-tauri/src/drive.rs`, `src/features/sync/driveFetch.ts`, `src/features/sync/driveFetch.test.ts`; modify `src-tauri/src/lib.rs`, `src-tauri/Cargo.toml`, `src-tauri/capabilities/default.json`, `package.json`, `src/sync/transport/transport.ts`, `src/sync/transport/gdrive.ts`, `src/sync/transport/gdrive.test.ts`, `src/features/sync/sync.ts`.

**Interfaces, produced:**

- Rust: `pub struct Drive` (`Default`, managed state holding `Mutex<Option<Client>>`)
- Rust: `async fn send(drive: &Drive, idle: Duration, request: Request) -> Result<Reply, String>`, where `Request { method: String, url: String, headers: Vec<(String, String)>, body: Option<String> }` and `Reply { status: u16, headers: Vec<(String, String)>, body: String }`
- Rust: `fn allowed(url: &Url) -> bool` and `fn send_limit(idle: Duration, bytes: usize) -> Duration`
- Command: `drive_fetch(webview, drive, method, url, headers, body) -> Result<Reply, String>`. Errors: `"timeout"`, `"forbidden"`, otherwise the network error's text.
- TS: `export const driveFetch: typeof globalThis.fetch` in `driveFetch.ts`
- TS: `export class TimedOut extends Error` in `transport.ts`, message `Google Drive did not answer in time`

- [ ] **Step 1: Write the Rust tests** in `drive.rs`, using a local `TcpListener` server like `background.rs`'s `download` helper:

  - `allows_only_google_apis_over_https`: true for `https://www.googleapis.com/drive/v3/files`; false for `http://www.googleapis.com/`, `https://www.googleapis.com.evil.com/`, `https://user@www.googleapis.com/`, `https://www.googleapis.com:8443/`, `https://example.com/`
  - `gives_uploads_time_for_their_size`: `send_limit(60 s, 0) == 60 s`; `send_limit(60 s, 1_000_000) == 100 s`
  - `reuses_the_connection`: two `send` calls to a keep-alive server; the server accepted 1 connection
  - `recovers_after_a_dropped_connection`: the server hangs up on the first connection without a reply; the first `send` is `Err`, the second returns status 200
  - `gives_up_on_a_stalled_reply`: with `idle` 300 ms, a server that never answers gives `Err("timeout")`, and so does one that stops halfway through the body
  - `keeps_a_slow_download_going`: 10 bytes, one every 200 ms, `idle` 1 s: the body is `xxxxxxxxxx`

- [ ] **Step 2:** Run `cargo test drive::`. Expected: fails to compile.

- [ ] **Step 3: Implement `drive.rs`.** Decisions:

  - `tokio = { version = "1", features = ["time"] }` in `Cargo.toml`, with a comment saying it's for time limits and already part of Tauri.
  - Build the client on first use, with `http2_keep_alive_interval(15 s)`, `http2_keep_alive_timeout(15 s)`, and a redirect policy that follows only `allowed` URLs. Set no `read_timeout`: it would also end long uploads.
  - Clone the client out of the lock; never hold the lock across an `await`.
  - Wrap `send()` in `tokio::time::timeout(send_limit(idle, body length))`, then each `chunk()` in `timeout(idle)`. `send_limit` adds 1 ms per 25 bytes, as `UPLOAD_MS_PER_BYTE` does today.
  - On any network error or timeout, clear the stored client.
  - The command checks `webview.label() == "main"` and `allowed(url)` before calling `send` with 60 s.

- [ ] **Step 4:** Run `cargo test drive:: && cargo clippy`. Expected: all pass, no warnings.

- [ ] **Step 5: Write `driveFetch.test.ts`**, mocking `invoke` from `@tauri-apps/api/core`:

  - A 204 with body `""` gives a `Response` with status 204 and doesn't throw.
  - `Location` and `Date` headers can be read from the response.
  - `invoke` rejecting with `"timeout"` rejects with `TimedOut`; with `"connection reset"`, a plain `Error` of that text.
  - Method, URL, headers (from a plain object) and a string body are passed on; the method defaults to `GET`, the body to `null`.

- [ ] **Step 6:** Run `pnpm test driveFetch`. Expected: FAIL, module missing. Then implement `driveFetch`, checking the reply with Zod, and run it again. Expected: PASS.

- [ ] **Step 7: Move the time limits out of `gdrive.ts`.** Remove the `AbortController`, the timers and the `TransformStream` from `call`. `TimedOut` is rethrown without a retry; every other fetch error keeps today's behavior (one retry for reads, then `Offline`). In `gdrive.test.ts`, delete the `slow connections` block (the Rust tests replace it) and change `gives up on a connection that never answers` so the fake throws `new TimedOut()`: expect that error and exactly one request.

- [ ] **Step 8: Switch over.** `sync.ts` passes `driveFetch`. In `lib.rs`, add `mod drive`, `.manage(drive::Drive::default())` and the command, and remove `.plugin(tauri_plugin_http::init())`. Remove the `http:default` entry from `default.json` and run `pnpm remove @tauri-apps/plugin-http`. Keep the Rust crate, with a comment that it provides `reqwest`.

- [ ] **Step 9:** Run `pnpm test && pnpm lint && pnpm typecheck` and `cargo test && cargo clippy`. Expected: all pass. Run `pnpm tauri dev`, press **Sync now**, and check that the sidebar shows a new sync time.

- [ ] **Step 10:** Commit: `perf(sync): keep one connection to Google Drive open`.

---

### Task 3: Upload in one request

**Files:** modify `src/sync/transport/transport.ts`, `src/sync/transport/gdrive.ts`, `src/sync/transport/gdrive.test.ts`.

**Interfaces:**

- Consumes: `TimedOut` from Task 2.
- Produces: `prepare?(): Promise<void>` on `Transport`: "Gets ready for the next uploads; called when no edit is waiting." `create` keeps its signature.

- [ ] **Step 1: Extend `fakeDrive`.** Answer `GET /drive/v3/files/generateIds` with `count` new IDs. A multipart create with an `id` in its metadata uses it, or answers 409 if that file exists. Add `state.loseReplies: number` (the next N creates land, then throw a network error) and `state.refuseIds: boolean` (a create with an `id` gets 400).

- [ ] **Step 2: Write the failing tests:**

  - `uploads a batch in one request once a batch went through`: after `prepare()` and a first `create`, a second `create` makes exactly `["POST /upload/drive/v3/files"]`
  - `looks the name up for the first upload of a run`: after `prepare()`, the first `create` makes a `GET /drive/v3/files`, then the `POST`
  - `sends a create once more after a lost reply, without a second copy`: `loseReplies = 1`; `create` returns a file, `drive.files.size` is 1, and 2 POSTs were made
  - `finds an upload that landed although both replies were lost`: `loseReplies = 2`; `create` rejects with `Offline`; the next `create` of the same path with another body returns `"exists"`; one file, still holding the first body
  - `says exists when the earlier upload lands after the name lookup`: `create` fails with nothing landed; the fake then adds the file under the tied ID right after the next name lookup; the next `create` returns `"exists"`; one file
  - `uploads without reserved ids as before`: without `prepare()`, every `create` looks the name up first
  - `drops ids Google refuses`: `refuseIds = true`; the first `create` rejects; the next `create` of the same path succeeds without an `id`
  - `gets new ids only when they run low`: calling `prepare()` twice makes one `generateIds` request, with `count=100` and `space=appDataFolder`

  Keep `doesn't repeat an upload whose connection dropped`: it covers uploads without a reserved ID. Use fake timers for the 1 s retry pause, as the read-retry test does.

- [ ] **Step 3:** Run `pnpm test gdrive`. Expected: the new tests FAIL.

- [ ] **Step 4: Implement `prepare` and `create`** with this state in `googleDriveTransport`:

```ts
/** File ids reserved from Drive for coming uploads. */
let ids: string[] = [];

/** The last create of this run went through, so the next batch number is certainly free. */
let sure = false;

/** Creates whose outcome is unknown: path → the id they were sent with. */
const tied = new Map<string, string>();
```

  `create(path, body)`, in order:

  1. `before = tied.get(path)`; `id = before ?? ids.pop()`. Bodies over `SIMPLE_MAX_BYTES` use no ID.
  2. If `!sure`, or `before` is set, or there is no `id`: look the name up. If found: untie the path, put an unused new `id` back, return `"exists"`.
  3. Set `sure = false`; tie `id` to the path; upload with `id` in the metadata. A dropped connection (not `TimedOut`) is retried once after `RETRY_MS`, only when there is an `id`.
  4. On 409: untie; return `"exists"` if `before` was set, otherwise the file with that `id` (this call's own first try landed) and set `sure = true`.
  5. On 400 or 404 with an `id`: untie, empty `ids`, throw as today.
  6. On success: untie, set `sure = true`, return the file.
  7. Any other error leaves the path tied and `sure` false.

  `prepare()` requests 100 IDs when fewer than 10 are left. Check the reply with Zod.

- [ ] **Step 5:** Run `pnpm test gdrive && pnpm lint && pnpm typecheck`. Expected: PASS.

- [ ] **Step 6:** Commit: `perf(sync): upload a batch in one request with a reserved id`.

---

### Task 4: Upload first, read in parallel

**Files:** modify `src/sync/engine.ts`, `src/sync/engine.test.ts`.

**Interfaces:** consumes `prepare?` from Task 3. `Engine.sync` keeps its signature.

- [ ] **Step 1: Write the failing tests** (wrap `w.cloud` methods to record calls, as the existing tests do):

  - `uploads an edit before listing once a round went through`: after one good round, the next round with an edit records `["create", "list"]`
  - `lists first on a device's first round and after a failed one`: both record `list` before `create`
  - `uploads nothing early while locked`: after a good round, set a keyring row the device has no key for; the round rejects with `Locked` and `create` was never called
  - `uploads everything again when the folder was deleted just before an early upload`: like the existing deleted-folder test, but A edits a note before its next round; a new device C then gets both notes
  - `keeps an edit made while its upload is on the way`: change the row inside `create`; after one more round, B has the newer text
  - `reads several batches at once and applies them in order`: A makes 8 rounds editing one note; B's reads finish in reverse order; the most reads open at once is 6; B ends with the last text and no conflict
  - `stops at a batch that vanished`: the read of batch 3 of 5 returns `null`; B's state has `read[A] === 2`
  - `writes its status hourly, not after every pull`: after B's first round, pulling another edit from A leaves B's status file unchanged; after `tick(3_600_001)`, the next round rewrites it
  - `gets ready for the next upload after a round`: `prepare` runs once, after everything else, and a rejecting `prepare` doesn't fail the round

- [ ] **Step 2:** Run `pnpm test engine`. Expected: the new tests FAIL.

- [ ] **Step 3: Implement:**

  - `let trusted = false`: the previous round of this run succeeded. In `round`, read it and set it to false; set it to true as the last step. After the first `recordIfChanged()`, if it was true, `state.started` is set and `status()` isn't `"locked"`, call `push(state)` before listing. The existing push stays: with an empty outbox it makes no request, and it sends what a deleted folder queued.
  - In `pull`, download the run of consecutive numbers with `Promise.all` in groups of 6 (`PARALLEL_READS`), then go through the results in order with today's rules: `null` ends the run, a damaged batch is skipped.
  - Write the status only when `now() - state.lastStatusAt > HOUR || deviceName() !== written?.name`. The second part also covers each app start. Remove `before`.
  - After the final `saveState` and `devicesIn`, call `prepare` and ignore its failure: the next upload then looks its name up.

- [ ] **Step 4:** Run `pnpm test`. Expected: all pass. If an older test relied on a status write after a pull, add a `tick` of over an hour there and keep its assertions.

- [ ] **Step 5:** Commit: `perf(sync): upload before listing and read batches in parallel`.

---

### Task 5: Shorter waits and quick retries

**Files:** modify `src/sync/transport/transport.ts`, `src/sync/transport/gdrive.test.ts`, `src/features/sync/sync.ts`.

**Interfaces, produced:** `export function pollDelay(intervalMs: number, sinceActivityMs: number): number` in `transport.ts`, beside `nextDelay`.

- [ ] **Step 1: Write the failing tests** next to the `nextDelay` test:

```ts
expect([1, 2, 3, 4, 7, 8].map((n) => nextDelay(new Error("offline"), n) / 1000)).toEqual([3, 6, 12, 24, 192, 300]);

// Quick while edits flow, for 2 minutes.
expect(pollDelay(10_000, 0)).toBe(3_000);

expect(pollDelay(60_000, 119_999)).toBe(3_000);

expect(pollDelay(10_000, 120_000)).toBe(10_000);

// Over a minute, the user is saving data.
expect(pollDelay(300_000, 0)).toBe(300_000);

expect(pollDelay(10_000, Infinity)).toBe(10_000);
```

  The `RetryLater` assertions stay as they are.

- [ ] **Step 2:** Run `pnpm test gdrive`. Expected: FAIL.

- [ ] **Step 3: Implement** `pollDelay`, and change `nextDelay`'s base so the first retry waits 3 s.

- [ ] **Step 4: Use them in `sync.ts`:** `PUSH_DELAY_MS = 500`. Add `let lastActivity = -Infinity`, set to `Date.now()` in `syncSoon()` and when a round returns `pulled > 0`. `pollMs()` returns `pollDelay(interval, Date.now() - lastActivity)`. Call it after the round, not before, so a pull counts at once.

- [ ] **Step 5:** Run `pnpm test && pnpm lint && pnpm typecheck`. Expected: PASS. Commit: `perf(sync): check and retry sooner while edits are flowing`.

---

### Task 6: Docs and real-world check

- [ ] **Step 1: Update the docs:**

  - `docs/sync-protocol.md`: §4 (one connection), §5 (order, 0.5 s, reserved IDs, retry), §6 (3 s checks, parallel reads, status hourly, retry delays)
  - `CLAUDE.md`: §2 (HTTP row, `tokio`, plugin list), §6.2, §6.5 (name check), §7 (capabilities)
  - `docs/user-guide.md` and `docs/guide/sync.md`: checks are quicker for 2 minutes after an edit, unless the interval is over a minute
  - `docs/stack-primer.md`: only if it says how the app reaches Google
  - Spec: status **accepted**

- [ ] **Step 2: Test by hand**, with the owner for the phone. Write the results into the spec's "Checks", including anything not tested:

  - Limit the network to about 400 kbit/s with 500 ms delay. Time an edit from the last key press to the other screen, 5 times, on `main` and on this branch. Target: about 4 s while edits are flowing.
  - On the same line, upload a snapshot of several megabytes. If the HTTP/2 pings end it, remove the two keep-alive settings and repeat.
  - Switch the phone from Wi-Fi to mobile data during a sync. Expected: it syncs again without a restart.
  - Run one device on the released version and one on this branch: edits arrive both ways.

- [ ] **Step 3:** Run every check once more (`pnpm test && pnpm lint && pnpm typecheck`, `cargo test && cargo clippy`). Commit: `docs(sync): describe lean sync rounds`.
