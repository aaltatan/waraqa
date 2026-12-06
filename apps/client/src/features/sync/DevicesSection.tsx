import { useEffect, useState } from "react";
import { isMobile } from "../../lib/platform";
import type { DeviceStatus } from "../../sync/files";
import { saveDevice, useSettings, useT } from "../settings/settings";
import { deviceId, pendingCount } from "./store";
import { listDevices, syncSoon, useSyncStatus } from "./sync";

/** A device not seen for this long no longer holds back log clean-up (docs/sync-protocol.md §7). */
const INACTIVE_MS = 90 * 24 * 3_600_000;

/** Settings → sync: this device's name, every device on the account, and uploads still waiting. */
export function DevicesSection() {
  const t = useT();

  const lang = useSettings((s) => s.prefs.language);

  const name = useSettings((s) => s.device.deviceName);

  const lastSyncAt = useSyncStatus((s) => s.lastSyncAt);

  const [devices, setDevices] = useState<(DeviceStatus & { inactive: boolean })[]>([]);

  const [me, setMe] = useState<string | null>(null);

  const [pending, setPending] = useState(0);

  // Read again after each sync round: it's what writes the status files and empties the outbox.
  useEffect(() => {
    let live = true;

    void Promise.all([listDevices(), deviceId(), pendingCount()])
      .then(([list, id, count]) => {
        if (live) {
          const now = Date.now();

          setDevices(
            list
              .sort((a, b) => b.last_seen_at - a.last_seen_at)
              .map((d) => ({ ...d, inactive: now - d.last_seen_at > INACTIVE_MS })),
          );

          setMe(id);

          setPending(count);
        }
      })
      .catch(() => undefined);

    return () => {
      live = false;
    };
  }, [lastSyncAt]);

  const when = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="space-y-2">
      <label className="flex flex-wrap items-center gap-2 text-sm">
        {t("sync.deviceName")}

        <input
          dir="auto"
          defaultValue={name}
          placeholder={isMobile ? "Android" : "Windows"}
          maxLength={40}
          onBlur={(e) => {
            if (e.target.value !== name) {
              void saveDevice({ deviceName: e.target.value.trim() }).then(syncSoon);
            }
          }}
          className="rounded border border-gray-300 px-2 py-1"
        />
      </label>

      {devices.length > 0 && (
        <div className="text-sm">
          <h3 className="font-medium">{t("sync.devices")}</h3>

          <ul className="mt-1 space-y-1">
            {devices.map((d) => {
              return (
                <li key={d.device_id} className={d.inactive ? "text-gray-400" : ""}>
                  <bdi className="font-medium">{d.name}</bdi>

                  {d.device_id === me && <span className="text-gray-500"> · {t("sync.thisDevice")}</span>}

                  <span className="block text-xs text-gray-500">
                    {d.inactive ? t("sync.inactive") : t("sync.lastSeen", { time: when.format(d.last_seen_at) })}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {pending > 0 && <p className="text-sm text-gray-500">{t("sync.pending", { count: pending })}</p>}
    </div>
  );
}
