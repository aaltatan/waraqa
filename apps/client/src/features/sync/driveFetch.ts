import { invoke } from "@tauri-apps/api/core";
import { z } from "zod";
import { TimedOut } from "../../sync/transport/transport";

const Reply = z.object({
  status: z.number().int(),
  headers: z.array(z.tuple([z.string(), z.string()])),
  body: z.string(),
});

/** `fetch` for Google Drive (text bodies only) through the one connection Rust keeps open (drive.rs). */
export const driveFetch: typeof globalThis.fetch = async (input, init = {}) => {
  let raw: unknown;

  try {
    raw = await invoke("drive_fetch", {
      method: init.method ?? "GET",
      url: input instanceof Request ? input.url : String(input),
      headers: [...new Headers(init.headers)],
      body: typeof init.body === "string" ? init.body : null,
    });
  } catch (e) {
    throw e === "timeout" ? new TimedOut() : new Error(String(e));
  }

  const { status, headers, body } = Reply.parse(raw);

  // A 204 (a delete's reply) may not have a body, not even an empty one.
  return new Response(body || null, { status, headers });
};
