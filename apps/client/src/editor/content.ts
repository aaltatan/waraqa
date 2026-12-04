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
