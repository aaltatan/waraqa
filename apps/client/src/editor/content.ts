/** A note body for the editor; drops empty text nodes, which TipTap rejects (it would show a blank note). */
export function parseContent(json: string): object | undefined {
  const isEmptyText = (n: unknown) => typeof n === "object" && n !== null && "text" in n && n.text === "";

  try {
    return JSON.parse(json, (key, value: unknown) =>
      key === "content" && Array.isArray(value) ? value.filter((n) => !isEmptyText(n)) : value,
    ) as object;
  } catch {
    return undefined;
  }
}

/**
 * Plain text (from the clipboard, or shared from another app) as a note body: one paragraph per
 * line. Empty lines get no text node, which the editor would reject.
 */
export function textToDoc(text: string) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");

  return {
    type: "doc",
    content: lines.map((line) =>
      line ? { type: "paragraph", content: [{ type: "text", text: line }] } : { type: "paragraph" },
    ),
  };
}
