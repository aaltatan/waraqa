import { useEffect, useState } from "react";
import { ConfirmButton } from "../../lib/ConfirmButton";
import { Icon } from "../../lib/Icon";
import { saveDevice, SYNC_EVERY, useSettings, useT } from "../settings/settings";
import { signIn, signOut } from "./account";
import { DevicesSection } from "./DevicesSection";
import { EncryptionSection } from "./EncryptionSection";
import { pollChanged, startSync, stop, syncNow, useSyncStatus } from "./sync";

const button = "inline-flex items-center gap-1.5 rounded px-3 py-1.5 hover:bg-gray-200";

const primary =
  "inline-flex items-center gap-1.5 rounded bg-accent px-3 py-1.5 text-on-accent hover:bg-accent/85 disabled:opacity-60";

/** True once `on` has stayed true for `ms`. */
function useAfter(on: boolean, ms: number) {
  const [after, setAfter] = useState(false);

  useEffect(() => {
    if (!on) {
      return;
    }

    const timer = setTimeout(() => setAfter(true), ms);

    return () => {
      clearTimeout(timer);

      setAfter(false);
    };
  }, [on, ms]);

  return on && after;
}

/** One line saying how sync is doing; empty when this device isn't syncing at all. */
export function SyncStatusLine({ className = "" }: { className?: string }) {
  const t = useT();

  const lang = useSettings((s) => s.prefs.language);

  const { state, lastSyncAt, error, clockOff } = useSyncStatus();

  // A quiet round takes a moment every few seconds: say "Syncing…" only for one that takes a while.
  const slow = useAfter(state === "syncing", 1_000);

  const message =
    error === "signed_out"
      ? t("sync.signedOut")
      : error === "locked"
        ? t("sync.locked")
        : error === "not_configured"
          ? t("sync.notConfigured")
          : slow
            ? t("sync.syncing")
            : error === "offline"
              ? t("sync.offline")
              : state === "error"
                ? t("sync.error", { error: error ?? "" })
                : state !== "off" && lastSyncAt
                  ? t("sync.synced", { time: new Intl.DateTimeFormat(lang, { timeStyle: "short" }).format(lastSyncAt) })
                  : null;

  if (!message && !clockOff) {
    return null;
  }

  // No network isn't a problem to fix: it says so quietly and sync retries by itself.
  const problem = state !== "syncing" && error !== null && error !== "offline";

  return (
    <div className={`space-y-1 text-sm ${className}`}>
      {/* An icon as well as the color, so a problem doesn't rely on seeing red. */}
      {message && (
        <p className={`flex items-start gap-1.5 ${problem ? "text-red-700" : "text-gray-500"}`}>
          <Icon name={problem ? "warning" : "sync"} className="mt-0.5 size-3.5 shrink-0" />

          {/* Raw errors can hold long URLs: wrap them anywhere and cap the height. */}
          <span className="line-clamp-3 min-w-0 wrap-anywhere">{message}</span>
        </p>
      )}

      {clockOff && (
        <p className="flex items-start gap-1.5 text-amber-700">
          <Icon name="warning" className="mt-0.5 size-3.5" />

          {t("sync.clockOff")}
        </p>
      )}
    </div>
  );
}

/** Settings → Google Drive sync: sign in or out, sync now. */
export function SyncSection() {
  const t = useT();

  const account = useSettings((s) => s.device.account);

  const syncEvery = useSettings((s) => s.device.syncEvery);

  const notifyRemote = useSettings((s) => s.device.notifyRemote);

  // Waiting for the encryption passphrase still counts as signed in.
  const syncing = useSyncStatus((s) => s.state !== "off" || s.error === "locked");

  const [busy, setBusy] = useState(false);

  const [error, setError] = useState<string | null>(null);

  async function connect() {
    setBusy(true);

    setError(null);

    try {
      await signIn();

      await startSync();
    } catch (e) {
      const message = String(e);

      setError(
        message === "not_configured"
          ? t("sync.notConfigured")
          : message === "offline"
            ? t("sync.signInOffline")
            : message,
      );
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    stop();

    // The account is kept on purpose: signing in again with it resumes sync instead of starting over.
    await signOut();
  }

  const signedIn = account !== null && syncing;

  return (
    <section className="space-y-3">
      <h2 className="font-semibold">{t("sync.title")}</h2>

      <p className="text-sm text-gray-500">{t("sync.explain")}</p>

      {signedIn ? (
        <>
          <p dir="auto">{t("sync.signedInAs", { name: account.name })}</p>

          <div className="flex gap-2">
            <button type="button" className={primary} onClick={syncNow}>
              <Icon name="sync" />

              {t("sync.now")}
            </button>

            <ConfirmButton
              className={button}
              title={t("confirm.signOut.title")}
              message={t("confirm.signOut.message")}
              action={t("sync.signOut")}
              onConfirm={() => void disconnect()}
            >
              <Icon name="logOut" />

              {t("sync.signOut")}
            </ConfirmButton>
          </div>

          <label className="flex items-center gap-3">
            <span>{t("sync.every")}</span>

            <select
              value={syncEvery}
              onChange={(e) => void saveDevice({ syncEvery: Number(e.target.value) }).then(pollChanged)}
              className="rounded border border-gray-300 bg-white px-2 py-1"
            >
              {SYNC_EVERY.map((s) => (
                <option key={s} value={s}>
                  {s < 60 ? t("sync.seconds", { count: String(s) }) : t("sync.minutes", { count: String(s / 60) })}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={notifyRemote}
              onChange={(e) => void saveDevice({ notifyRemote: e.target.checked })}
            />

            {t("sync.notifyRemote")}
          </label>

          <DevicesSection />

          <EncryptionSection />
        </>
      ) : (
        <button type="button" className={primary} disabled={busy} onClick={() => void connect()}>
          <Icon name="logIn" />

          {busy ? t("sync.signingIn") : t("sync.signIn")}
        </button>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}

      <SyncStatusLine />
    </section>
  );
}
