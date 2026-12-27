import { invoke } from "@tauri-apps/api/core";
import { z } from "zod";
import { readKeyring, saveKeyring } from "../features/sync/store";
import type { Cipher } from "../sync/engine";

const Status = z.enum(["off", "ready", "locked"]);

const Texts = z.array(z.string());

const Opened = z.array(z.string().nullable());

/** The sync engine's cipher: the crypto and the key stay in Rust (src-tauri/src/crypto.rs). */
export const rustCipher: Cipher = {
  status: async () => Status.parse(await invoke("crypto_status", { keyring: await readKeyring() })),
  encrypt: async (items) => Texts.parse(await invoke("crypto_encrypt", { items })),
  decrypt: async (items) => Opened.parse(await invoke("crypto_decrypt", { items })),
};

/** Turns encryption on with this passphrase (or sets a new one, keeping the same key). */
export async function setPassphrase(passphrase: string) {
  await saveKeyring(z.string().parse(await invoke("crypto_wrap", { passphrase })));
}

/** Gets the key from the synced keyring. Rejects with "wrong_passphrase". */
export async function unlock(passphrase: string) {
  const keyring = await readKeyring();

  if (keyring) {
    await invoke("crypto_unlock", { passphrase, keyring });
  }
}

/** On sign-out: this device forgets the key. */
export function forgetKey() {
  return invoke("crypto_forget");
}
