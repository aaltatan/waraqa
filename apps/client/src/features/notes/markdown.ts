import { invoke } from "@tauri-apps/api/core";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { save } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { z } from "zod";

/** A ProseMirror (TipTap) JSON node, as stored in notes.content. */
type Node = {
  type: string;
  attrs?: Record<string, unknown>;
  text?: string;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  content?: Node[];
};

const Node: z.ZodType<Node> = z.lazy(() =>
  z.object({
    type: z.string(),
    attrs: z.record(z.string(), z.unknown()).optional(),
    text: z.string().optional(),
    marks: z.array(z.object({ type: z.string(), attrs: z.record(z.string(), z.unknown()).optional() })).optional(),
    content: z.array(Node).optional(),
  }),
);

// shortcut: text isn't escaped, so a literal "*" or "#" in a note can read as Markdown; escape
// when exports get used for more than reading.
function marked(node: Node): string {
  let s = node.text ?? "";

  if (s.trim() === "") {
    return s;
  }

  for (const mark of node.marks ?? []) {
    if (mark.type === "bold") {
      s = `**${s}**`;
    } else if (mark.type === "italic") {
      s = `*${s}*`;
    } else if (mark.type === "strike") {
      s = `~~${s}~~`;
    } else if (mark.type === "code") {
      s = `\`${s}\``;
    } else if (mark.type === "link" && typeof mark.attrs?.href === "string") {
      s = `[${s}](${mark.attrs.href})`;
    }
  }

  return s;
}

const inline = (node: Node) => (node.content ?? []).map((n) => (n.type === "hardBreak" ? "  \n" : marked(n))).join("");

/** A list item: the marker on its first line, the rest indented under it. */
function item(marker: string, node: Node): string[] {
  const lines = (node.content ?? []).flatMap(block);

  const pad = " ".repeat(marker.length);

  return lines.map((line, i) => (i === 0 ? marker : line === "" ? "" : pad) + line);
}

function block(node: Node): string[] {
  const children = node.content ?? [];

  switch (node.type) {
    case "paragraph":
      return inline(node).split("\n");

    case "heading":
      return ["#".repeat(Number(node.attrs?.level ?? 1)) + " " + inline(node)];

    case "bulletList":
      return children.flatMap((c) => item("- ", c));

    case "orderedList": {
      const start = Number(node.attrs?.start ?? 1);

      return children.flatMap((c, i) => item(`${start + i}. `, c));
    }

    case "taskList":
      return children.flatMap((c) => item(c.attrs?.checked === true ? "- [x] " : "- [ ] ", c));

    case "blockquote":
      return children.flatMap(block).map((line) => "> " + line);

    case "codeBlock":
      return ["```" + String(node.attrs?.language ?? ""), ...inline(node).split("\n"), "```"];

    case "image":
      return [`![${String(node.attrs?.alt ?? "").replace(/[[\]]/g, "")}](${String(node.attrs?.src ?? "")})`];

    case "horizontalRule":
      return ["---"];

    case "table": {
      // A cell's paragraphs join with <br>, since a Markdown table row is one line.
      const rows = children.map(
        (row) =>
          "| " + (row.content ?? []).map((cell) => (cell.content ?? []).flatMap(block).join("<br>")).join(" | ") + " |",
      );

      const cols = children[0]?.content?.length ?? 0;

      return [rows[0] ?? "", "|" + " --- |".repeat(cols), ...rows.slice(1)];
    }

    default:
      return children.flatMap(block);
  }
}

/** The note body as Markdown; blocks are separated by a blank line. */
export function toMarkdown(content: string): string {
  const doc = Node.parse(JSON.parse(content));

  return (doc.content ?? []).map((n) => block(n).join("\n")).join("\n\n") + "\n";
}

/** Saves the note as a Markdown or plain-text file where the user picks. False if cancelled. */
export async function exportNote(note: { title: string; content: string; content_text: string }, kind: "md" | "txt") {
  // Characters Windows and Android don't allow in file names.
  const name = (note.title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "note").slice(0, 60);

  const path = await save({
    defaultPath: `${name}.${kind}`,
    filters: [{ name: kind === "md" ? "Markdown" : "Text", extensions: [kind] }],
  });

  if (!path) {
    return false;
  }

  await writeTextFile(path, kind === "md" ? toMarkdown(note.content) : note.content_text);

  return true;
}

/** Export ▸ Copy as Markdown (Windows): the note, its title as a heading, on the clipboard. */
export function copyMarkdown(note: { title: string; content: string }) {
  return writeText((note.title ? `# ${note.title}

` : "") + toMarkdown(note.content));
}

/** Share… (Android): the phone's share sheet with the note's text, so it can go to any app (src-tauri/src/share.rs). */
export function shareNote(note: { title: string; content_text: string }) {
  return invoke("share_text", { title: note.title, text: note.content_text });
}

/** Send by email / Send to WhatsApp (Windows): the mail app or WhatsApp with the note's text (windows.rs share_to). */
export function sendNote(note: { title: string; content_text: string }, target: "email" | "whatsapp") {
  return invoke("share_to", { target, title: note.title, text: note.content_text });
}
