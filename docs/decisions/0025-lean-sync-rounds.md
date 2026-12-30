# 0025 — Lean sync rounds: small edits arrive fast on slow 3G

Status: **accepted** · 2026-12-30

## Context

The owner wants a small text edit to reach their other devices as fast as possible, and sync to stay
dependable on slow 3G. On such a line the waiting comes from round trips to Google, not from the size
of a small edit (2–4 KB). Today:

- **Every request opens a new connection.** `tauri-plugin-http` builds a new client per call. From a
  PC, a request took about 390 ms on a new connection and 115 ms on a reused one. The setup also costs
  about 7 KB: roughly 60 MB a day at one check every 10 s.
- **One edit takes three requests in a row:** list the changes, look the batch's name up, upload.
- **Waits:** 1.5 s before uploading, then up to 10 s until the other device checks.
- **One failed round means a minute's wait** (then 2, then 4 minutes), and a dropped upload is never
  tried again inside the round.

With a 0.5 s round trip that adds up to about 17 s per edit (calculated, not measured).

## Goals

- About 4 s from the end of typing to the other device's screen while edits are flowing, at a 0.5 s
  round trip. The first edit after a quiet time still waits for the other device's next normal check.
- One request to upload an edit.
- A dropped connection costs seconds, not a minute.

**Not goals:** compression, sending images separately, a faster first sync, instant push (it needs a
server of ours), changes to the Android background check.

**Must not happen:** a lost or duplicated edit, a change to the file formats, or a device on an older
app version that stops syncing.

## Approaches

- **A. Reuse the connection only.** Smallest change, about 9 s per edit. Waits and retries stay.
- **B. Lean rounds (chosen by the owner).** A, plus a one-request upload, shorter waits and quick
  retries. About 4 s. The upload code needs care and tests.
- **C. B, plus the edit's text in the file's metadata**, so the check itself brings it. Saves one more
  round trip (about 3.5 s) but relies on a size limit Google doesn't document.

## Design

### 1. One connection, kept open

- A new Rust command, `drive_fetch`, sends the Drive requests through one shared `reqwest` client. It
  takes the method, URL, headers and text body, and returns the status, headers and text.
- It accepts only `https://www.googleapis.com/` URLs, checked on the parsed URL and on redirects, and
  only calls from the main window. Today's `http:default` permission gives the same limits, and an app
  command doesn't get them by itself.
- **Dead connections:** a phone that changes network leaves a connection that looks open. HTTP/2
  pings run while a request is waiting, so a dead one is noticed in about 30 s. On a slow line a ping would
  wait behind a big upload and end it, so bodies over 100 kB get a connection of their own without
  pings. After any network
  error the client is thrown away and the next request builds a new one, which also picks up a changed
  VPN or proxy.
- **Time limits stay as they are** (60 s without an answer or new data, extra time for big uploads)
  but move into Rust, since the UI can't cancel a running command.
- `googleDriveTransport` keeps taking an injected `fetch`; a small adapter wraps the command, so the
  transport stays testable without Tauri. "No network" and "timed out" stay separate errors.
- The JS package `@tauri-apps/plugin-http` and its permission go away. The Rust crate stays: it
  provides `reqwest`.

### 2. Upload in one request

- **Reserved IDs.** Drive hands out file IDs in advance (`files.generateIds`, `space=appDataFolder`).
  The transport gets 100 at a time, keeps them in memory, and refills after a round, never while an
  edit waits. With none left, uploading works as today.
- **No name lookup when the name is certainly free.** `create` skips it only if this run has already
  uploaded a batch successfully and the last upload didn't fail. Otherwise it looks the name up as
  today.
- **Safe retry.** A create with a reserved ID that loses its connection is sent once more with the
  same ID and body. If Drive answers 409, the first one landed, and it counts as sent.
- **After a create that failed completely**, the ID stays tied to that batch number until the outcome
  is known. The next round looks the name up and, if it isn't there, uploads with the same ID. A 409
  (on either try) then means an earlier upload landed after all. That batch may hold fewer changes, so this returns
  `"exists"` and the engine moves to the next number, as it does today.
- **Upload before listing.** Once a round has succeeded in this run, the next round uploads its
  outbox first and lists afterwards. The first round of a run, a round after a failure and a device's
  first sync keep today's order. The check for a locked device stays before every upload. A deleted
  Drive folder is still noticed by the listing that follows, which queues everything again.

### 3. Shorter waits

- The pause before uploading goes from 1.5 s to 0.5 s (the editor's own 0.4 s save delay stays).
- For 2 minutes after a local edit or one from another device, checks run every 3 s. Then the chosen
  interval applies again. An interval over 1 minute is left alone: that user is saving data.
- **Reading several batches at once.** Shorter pauses make more, smaller batches. Missing batches of a
  device are downloaded up to 6 at a time and still applied in `seq` order, stopping at the first gap.
- **Fewer status writes.** A device rewrites its status file when it is over an hour old or renamed,
  and once per app start, no longer after every pull. The `read` vector in it only serves the daily clean-up, where an older
  value just keeps log batches a little longer.

### 4. Quick retries

- Failed rounds wait 3, 6, 12, 24… seconds, up to 5 minutes, instead of starting at 1 minute.
- `Retry-After` from Google is honored as today.

## Checks

First, before building the rest: with a signed-in debug build, create a file with a reserved ID in
the app folder, repeat it and confirm the 409. If that fails, stop and rethink part 2.

Automated tests:

- An edit after a quiet round makes exactly one request before it is uploaded.
- Lost reply, then retry: one file, nothing lost, nothing sent twice.
- Both tries fail but one landed; the note is edited again: the newer edit still arrives.
- No reserved IDs left: uploading still works.
- First round, a round after a failure, and a locked device: no upload before the listing.
- Batches that finish downloading out of order are applied in order; a gap stops the run.
- The new retry delays, and the 3 s checks starting and ending.
- Rust: a big upload goes over its own connection, and the shared one stays open.
- Rust: refuses other hosts, reuses the connection, recovers after a dropped one, keeps a slow
  download going, gives up on a stalled one.

By hand: two devices with the network slowed to 3G, timing an edit before and after; switching between
Wi-Fi and mobile data in the middle of a sync.

Results, 2026-12-30, on a PC with normal internet:

- Drive takes reserved IDs in the app folder, and answers 409 to a second create with the same one.
- Over the kept connection a request took 117–135 ms, after 354 ms for the first.
- A first sync of an existing account and quiet rounds went through without errors.
- **Not tested yet:** timing an edit between two devices, a slowed network, switching between Wi-Fi and
  mobile data, and a device on the released version next to one on this one.

## Consequences

- The phone's radio works more while edits are flowing. Quiet checks get much cheaper.
- More, smaller log batches between daily clean-ups.
- Settings may show another device's "last seen" up to an hour late, as it already can today when
  nothing changes.
- `tokio` becomes a direct Rust dependency for the time limits. Tauri already includes it, so the app
  doesn't grow, but the project's rules ask for the owner's OK.
- To update with the code: `docs/sync-protocol.md`, CLAUDE.md §2, §6.2 and §7, and the user guide
  where it describes sync timing.

## Calls made while writing this

These weren't discussed with the owner: 100 reserved IDs, 6 downloads at once, 2 minutes of quick
checks, the 1-minute cut-off, fewer status writes, and removing the JS HTTP package.
