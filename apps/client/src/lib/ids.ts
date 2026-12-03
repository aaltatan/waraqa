/** UUIDv7 (RFC 9562): 48-bit ms timestamp + random bits, so ids sort by creation time. */
export function uuidv7(now = Date.now()): string {
  const b = crypto.getRandomValues(new Uint8Array(16));

  for (let i = 0; i < 6; i++) {
    b[i] = Math.floor(now / 2 ** (8 * (5 - i))) % 256;
  }

  b[6] = (b[6] & 0x0f) | 0x70;

  b[8] = (b[8] & 0x3f) | 0x80;

  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Android wants a number per notification: a stable 31-bit hash of the reminder id. */
export function notificationId(reminderId: string): number {
  let h = 0;

  for (const c of reminderId) {
    h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0;
  }

  return h & 0x7fffffff;
}
