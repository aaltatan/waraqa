import { z } from "zod";
import { RetryLater, type Transport } from "./transport";

const ROOT = "https://graph.microsoft.com/v1.0/me/drive/special/approot";

/** Paths are built from device ids and fixed names only, but encode each segment anyway. */
const at = (path: string) => `${ROOT}:/${path.split("/").map(encodeURIComponent).join("/")}`;

const Children = z.object({
  value: z.array(z.object({ name: z.string() })),
  "@odata.nextLink": z.string().optional(),
});

export type OneDriveOptions = {
  fetch: typeof globalThis.fetch;
  /** A valid access token; `force` asks for a fresh one after a 401. */
  token: (force: boolean) => Promise<string>;
  /** Called with server time minus device time (ms), from each response's Date header. */
  onSkew?: (ms: number) => void;
};

/** The user's OneDrive app folder (`Apps/Waraqa`) through Microsoft Graph. */
export function oneDriveTransport({ fetch, token, onSkew }: OneDriveOptions): Transport {
  async function call(url: string, init: RequestInit = {}, retried = false): Promise<Response> {
    const res = await fetch(url, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${await token(retried)}` },
    });

    const date = res.headers.get("Date");

    if (date && onSkew) {
      onSkew(Date.parse(date) - Date.now());
    }

    if (res.status === 401 && !retried) {
      return call(url, init, true);
    }

    if (res.status === 429 || res.status === 503) {
      throw new RetryLater(Number(res.headers.get("Retry-After")) || 30);
    }

    return res;
  }

  async function ok(res: Response, what: string) {
    if (!res.ok) {
      throw new Error(`OneDrive ${what} failed: HTTP ${res.status} ${await res.text()}`);
    }

    return res;
  }

  return {
    async list(folder) {
      const names: string[] = [];

      let url: string | undefined = `${at(folder)}:/children?$select=name&$top=999`;

      while (url) {
        const res = await call(url);

        if (res.status === 404) {
          return [];
        }

        const page = Children.parse(await (await ok(res, "list")).json());

        names.push(...page.value.map((v) => v.name));

        url = page["@odata.nextLink"];
      }

      return names;
    },

    async read(path) {
      const res = await call(`${at(path)}:/content`);

      if (res.status === 404) {
        return null;
      }

      return (await ok(res, "read")).text();
    },

    async create(path, body) {
      // conflictBehavior=fail: log batches are never overwritten.
      const res = await call(`${at(path)}:/content?@microsoft.graph.conflictBehavior=fail`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body,
      });

      if (res.status === 409) {
        return "exists";
      }

      await ok(res, "upload");

      return "created";
    },

    async put(path, body) {
      await ok(
        await call(`${at(path)}:/content`, { method: "PUT", headers: { "Content-Type": "application/json" }, body }),
        "upload",
      );
    },

    async remove(path) {
      const res = await call(at(path), { method: "DELETE" });

      if (res.status !== 404) {
        await ok(res, "delete");
      }
    },
  };
}
