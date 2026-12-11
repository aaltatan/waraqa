import { useEffect, useState } from "react";
import { rustCipher, setPassphrase, unlock } from "../../crypto/cipher";
import { onChange } from "../../lib/events";
import { useT } from "../settings/settings";
import { encryptionChanged, useSyncStatus } from "./sync";
import { Icon } from "../../lib/Icon";

const MIN_LENGTH = 8;

const field = "w-full max-w-xs rounded border border-gray-300 bg-white px-2 py-1";

const primary = "rounded bg-accent px-3 py-1.5 text-on-accent hover:bg-accent/85 disabled:opacity-60";

/** Under Google Drive sync: turn end-to-end encryption on, or unlock it on another device. */
export function EncryptionSection() {
  const t = useT();

  const [status, setStatus] = useState<"off" | "ready" | "locked" | null>(null);

  const [first, setFirst] = useState("");

  const [second, setSecond] = useState("");

  const [busy, setBusy] = useState(false);

  const [error, setError] = useState<string | null>(null);

  const syncState = useSyncStatus((s) => s.state);

  useEffect(() => {
    const load = () => void rustCipher.status().then(setStatus);

    load();

    const unlisten = onChange((c) => c.type === "keyring" && load());

    return () => void unlisten.then((f) => f());
  }, [syncState]);

  async function run(job: () => Promise<void>) {
    setBusy(true);

    setError(null);

    try {
      await job();

      setFirst("");

      setSecond("");

      setStatus(await rustCipher.status());

      await encryptionChanged();
    } catch (e) {
      setError(String(e) === "wrong_passphrase" ? t("crypto.wrong") : String(e));
    } finally {
      setBusy(false);
    }
  }

  function turnOn() {
    if (first.length < MIN_LENGTH) {
      setError(t("crypto.tooShort", { count: MIN_LENGTH }));
    } else if (first !== second) {
      setError(t("crypto.mismatch"));
    } else {
      void run(() => setPassphrase(first));
    }
  }

  if (status === null) {
    return null;
  }

  return (
    <div className="space-y-2 border-t border-gray-200 pt-3">
      <h3 className="font-semibold">{t("crypto.title")}</h3>

      {status === "ready" && <p>{t("crypto.on")}</p>}

      {status === "off" && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();

            turnOn();
          }}
        >
          <p className="text-sm text-gray-600">{t("crypto.explain")}</p>

          <input
            type="password"
            autoComplete="new-password"
            value={first}
            placeholder={t("crypto.passphrase")}
            aria-label={t("crypto.passphrase")}
            onChange={(e) => setFirst(e.target.value)}
            className={field}
          />

          <input
            type="password"
            autoComplete="new-password"
            value={second}
            placeholder={t("crypto.repeat")}
            aria-label={t("crypto.repeat")}
            onChange={(e) => setSecond(e.target.value)}
            className={field}
          />

          <button type="submit" className={`flex items-center gap-1.5 ${primary}`} disabled={busy}>
            <Icon name="lock" />

            {busy ? t("crypto.working") : t("crypto.turnOn")}
          </button>
        </form>
      )}

      {status === "locked" && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();

            void run(() => unlock(first));
          }}
        >
          <p className="text-sm text-gray-600">{t("crypto.lockedExplain")}</p>

          <input
            type="password"
            autoComplete="current-password"
            value={first}
            placeholder={t("crypto.passphrase")}
            aria-label={t("crypto.passphrase")}
            onChange={(e) => setFirst(e.target.value)}
            className={field}
          />

          <button type="submit" className={`flex items-center gap-1.5 ${primary}`} disabled={busy || first === ""}>
            <Icon name="unlock" />

            {busy ? t("crypto.working") : t("crypto.unlock")}
          </button>
        </form>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
