/** While typing, a new version at most this often per note. */
export const VERSION_GAP = 10 * 60_000;

type Body = { content: string; content_text: string };

/**
 * Whether the note's current body is worth keeping as a version: not empty, not the same as the
 * last version, and (unless forced) the last version is at least VERSION_GAP old.
 */
export function keepRule(
  body: Body,
  last: (Body & { created_at: number }) | null,
  now: number,
  force: boolean,
): boolean {
  if (body.content_text.trim() === "") {
    return false;
  }

  if (!last) {
    return true;
  }

  if (last.content === body.content) {
    return false;
  }

  return force || now - last.created_at >= VERSION_GAP;
}
