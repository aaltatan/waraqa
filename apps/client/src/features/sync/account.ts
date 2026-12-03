import { invoke } from "@tauri-apps/api/core";
import { z } from "zod";
import { saveDevice, useSettings } from "../settings/settings";
import { forgetKey } from "../../crypto/cipher";
import { resetSyncState } from "./store";

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

const random = (n: number) => base64url(crypto.getRandomValues(new Uint8Array(n)));

/** The ID token's claims we use: a stable account id and something to show. */
const Claims = z.object({
  oid: z.string().optional(),
  sub: z.string(),
  name: z.string().optional(),
  preferred_username: z.string().optional(),
});

function readIdToken(idToken: string) {
  const part = idToken.split(".")[1] ?? "";

  const json = new TextDecoder().decode(
    Uint8Array.from(atob(part.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)),
  );

  const claims = Claims.parse(JSON.parse(json));

  return { id: claims.oid ?? claims.sub, name: claims.preferred_username ?? claims.name ?? "" };
}

/** Opens the browser for Microsoft sign-in (PKCE) and remembers which account this device uses. */
export async function signIn() {
  const verifier = random(32);

  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));

  const challenge = base64url(new Uint8Array(digest));

  const idToken = await invoke<string>("auth_sign_in", { challenge, verifier, state: random(16) });

  const account = readIdToken(idToken);

  // Another account's OneDrive is a different cloud copy: start its sync from scratch (local notes upload to it).
  if (account.id !== useSettings.getState().device.account?.id) {
    await resetSyncState();
  }

  await saveDevice({ account });
}

/** Forgets the tokens. Notes stay on this device; signing in again with the same account resumes sync. */
export async function signOut() {
  await invoke("auth_sign_out");

  await forgetKey();
}

export function accessToken(force: boolean) {
  return invoke<string>("auth_token", { force });
}

export function isSignedIn() {
  return invoke<boolean>("auth_signed_in");
}
