import { invoke } from "@tauri-apps/api/core";
import { error as logError } from "@tauri-apps/plugin-log";
import { z } from "zod";
import { create } from "zustand";
import { rustCipher } from "../../crypto/cipher";
import { notifyChange } from "../../lib/events";
import { createClock, hlcNode } from "../../lib/hlc";
import { isMobile } from "../../lib/platform";
import { createEngine } from "../../sync/engine";
import { googleDriveTransport } from "../../sync/transport/gdrive";
import type { DeviceStatus } from "../../sync/files";
import { nextDelay, pollDelay } from "../../sync/transport/transport";
import { useSettings } from "../settings/settings";
import { accessToken, isSignedIn } from "./account";
import { driveFetch } from "./driveFetch";
import { deviceId, newestHlc, saveDeviceNames, sqliteStore } from "./store";

// The one sync loop on this device: in the manager window on Windows, in the app's only window on Android.

export type SyncStatus = {
  state: "off" | "idle" | "syncing" | "error";
  lastSyncAt: number | null;
  /** Shown to the user as is; "signed_out" and "not_configured" get their own messages. */
  error: string | null;
  /** This device's clock is more than 2 minutes off Google's. */
  clockOff: boolean;
};

export const useSyncStatus = create<SyncStatus>(() => ({
  state: "off",
  lastSyncAt: null,
  error: null,
  clockOff: false,
}));

/** When a note was last edited, here or (as far as this device knows) on another device. */
let lastActivity = -Infinity;

/** How long until the next check for other devices' changes (Settings → Google Drive sync). */
function pollMs() {
  return pollDelay(useSettings.getState().device.syncEvery * 1000, Date.now() - lastActivity);
}

/** Local edits are collected for this long before uploading. */
const PUSH_DELAY_MS = 500;

let engine: ReturnType<typeof createEngine> | null = null;

let timer: ReturnType<typeof setTimeout> | undefined;

let running = false;

let again = false;

let failures = 0;

/** The device names last saved for the conflict banner, as JSON. */
let savedNames = "";

/** Something may have been edited locally since the last table scan (set by syncSoon and friends). */
let dirty = true;

let rounds = 0;

/** Every this many rounds the tables are scanned anyway, in case a change event was missed. */
const FULL_SCAN_EVERY = 10;

/** Answers the engine's "edited since last asked?" and resets. */
function takeDirty() {
  const was = dirty;

  dirty = false;

  return was;
}

function schedule(ms: number) {
  clearTimeout(timer);

  // Android freezes a hidden app anyway; coming back syncs at once (startMobile's visibilitychange).
  if (isMobile && document.visibilityState === "hidden" && ms > 0) {
    return;
  }

  if (engine) {
    timer = setTimeout(() => void run(), ms);
  }
}

/** How soon to try again while Android's background sync has its turn. */
const BUSY_MS = 1_000;

const Turn = z.enum(["go", "stale", "busy"]);

/**
 * Android: the background sync (app/mobile/background.ts) may be running, or have run while this page
 * slept. Then everything on screen is read again at once, so nobody types into an outdated note.
 * False while it runs (or once syncing was stopped): two engines at once would upload under the same batch number.
 */
async function takeTurn(): Promise<boolean> {
  const turn = isMobile ? Turn.parse(await invoke("sync_begin")) : "go";

  if (turn !== "go") {
    for (const type of ["settings", "group", "tag", "note", "reminder"] as const) {
      await notifyChange({ type, source: "sync" });
    }
  }

  if (turn === "stale") {
    const fresh = await connect();

    // Unless syncing was stopped meanwhile (signed out).
    engine &&= fresh;
  }

  return turn !== "busy" && engine !== null;
}

async function run() {
  if (!engine) {
    return;
  }

  if (running) {
    again = true;

    return;
  }

  running = true;

  useSyncStatus.setState({ state: "syncing" });

  let next: number;

  // shortcut: periodic full scan covers a missed change event; drop it once events are trusted.
  if (rounds++ % FULL_SCAN_EVERY === 0) {
    dirty = true;
  }

  try {
    if (!(await takeTurn())) {
      running = false;

      schedule(BUSY_MS);

      return;
    }

    const { pulled, skipped, devices } = await engine.sync({ localChanged: takeDirty });

    if (skipped > 0) {
      void logError(`Sync skipped ${skipped} damaged or unknown item(s)`);
    }

    const names = Object.fromEntries(devices.map((d) => [hlcNode(d.device_id), d.name]));

    if (JSON.stringify(names) !== savedNames) {
      savedNames = JSON.stringify(names);

      await saveDeviceNames(names);
    }

    if (pulled > 0) {
      lastActivity = Date.now();
    }

    failures = 0;

    next = pollMs();

    useSyncStatus.setState({ state: "idle", lastSyncAt: Date.now(), error: null });
  } catch (e) {
    // The scan may not have finished: do it again next round.
    dirty = true;

    const message = e instanceof Error ? e.message : String(e);

    // Waits for the user: signing in again, setting up the app, or the encryption passphrase.
    if (message === "signed_out" || message === "not_configured" || message === "locked") {
      stop();

      useSyncStatus.setState({ state: "off", error: message });

      running = false;

      return;
    }

    failures++;

    // Offline or failing: back off to at most 5 minutes.
    next = nextDelay(e, failures);

    useSyncStatus.setState({ state: "error", error: message });

    // The details (Drive's reply, the network error) go to the log only.
    const cause = e instanceof Error && e.cause !== undefined ? `: ${String(e.cause)}` : "";

    void logError(`Sync failed: ${message}${cause}`);
  } finally {
    if (isMobile) {
      await invoke("sync_end");
    }
  }

  running = false;

  if (again) {
    again = false;

    next = 0;
  }

  schedule(next);
}

async function connect() {
  const id = await deviceId();

  // Google's time minus this device's, once it's more than 2 minutes off (the Date header is only
  // accurate to a second or so). Stamps then use Google's time: a device whose clock is a year ahead
  // would otherwise win every merge, and push every other device's clock ahead too.
  let skew = 0;

  const clock = createClock(id, () => Date.now() + skew);

  const newest = await newestHlc();

  if (newest) {
    clock.see(newest);
  }

  return createEngine({
    transport: googleDriveTransport({
      fetch: driveFetch,
      token: accessToken,
      onSkew: (ms) => {
        const off = Math.abs(ms) > 2 * 60_000;

        skew = off ? ms : 0;

        useSyncStatus.setState({ clockOff: off });
      },
    }),
    store: sqliteStore,
    cipher: rustCipher,
    clock,
    deviceId: id,
    deviceName: () => useSettings.getState().device.deviceName.trim() || (isMobile ? "Android" : "Windows"),
    platform: isMobile ? "android" : "windows",
  });
}

/** Starts syncing if this device is signed in; safe to call again (after sign-in). */
export async function startSync() {
  if (engine || !(await isSignedIn())) {
    return;
  }

  engine = await connect();

  // Back online: sync now instead of waiting out the backoff. (The same listener is only added once.)
  window.addEventListener("online", syncNow);

  schedule(0);
}

/** After turning encryption on or unlocking it here: send everything again, encrypted. */
export async function encryptionChanged() {
  await startSync();

  await engine?.encryptAll();

  syncNow();
}

export function stop() {
  clearTimeout(timer);

  failures = 0;

  dirty = true;

  engine = null;

  useSyncStatus.setState({ state: "off" });
}

function request(ms: number) {
  // A round is already running: go again right after it, or its end would push this one back to the poll.
  if (running) {
    again = true;

    return;
  }

  schedule(ms);
}

/** After a local edit: upload once the burst of edits is over. */
export function syncSoon() {
  dirty = true;

  lastActivity = Date.now();

  request(PUSH_DELAY_MS);
}

/** The check interval changed: wait the new interval from now, not the rest of the old one. */
export function pollChanged() {
  request(pollMs());
}

export function syncNow() {
  dirty = true;

  request(0);
}

/** A window got focus: the user is back, so sync unless that happened moments ago (clicking between notes). */
export function syncOnFocus() {
  const { lastSyncAt } = useSyncStatus.getState();

  if (lastSyncAt === null || Date.now() - lastSyncAt > 10_000) {
    syncNow();
  }
}

/** Before quitting: one more round, so edits from the last moments go up; waits at most `ms`. */
export async function flushSync(ms: number) {
  if (!engine) {
    return;
  }

  const flushed = (async () => {
    // Let a round that's running finish: it may have recorded edits before the latest ones.
    while (running) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    // From here to run() setting `running` nothing awaits, so no scheduled round can start in between.
    clearTimeout(timer);

    dirty = true;

    await run();
  })();

  await Promise.race([flushed, new Promise((resolve) => setTimeout(resolve, ms))]);
}

/** Every device syncing with this account, as their status files say; empty while not syncing. */
export async function listDevices(): Promise<DeviceStatus[]> {
  return engine ? engine.devices() : [];
}
