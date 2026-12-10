import { parseContent } from "../../editor/content";
import type { DocNode } from "./checklist";
import type { Note } from "./notes";
import { changeEach } from "./undo";

type Body = Pick<Note, "title" | "content" | "content_text">;

const blocks = (note: Body): DocNode[] => {
  const doc = parseContent(note.content) as DocNode | undefined;

  return doc?.content ?? [];
};

/**
 * One body from several notes, in order: the first note's body, then each other note's title (in
 * bold, when it has one) and body, set apart by a line.
 */
export function mergeBodies(notes: Body[]): Pick<Note, "content" | "content_text"> {
  const [first, ...rest] = notes;

  const content = [
    ...blocks(first),
    ...rest.flatMap((n) => [
      { type: "horizontalRule" },
      ...(n.title ? [{ type: "paragraph", content: [{ type: "text", text: n.title, marks: [{ type: "bold" }] }] }] : []),
      ...blocks(n),
    ]),
  ];

  const text = [first.content_text, ...rest.map((n) => [n.title, n.content_text].filter(Boolean).join("\n"))];

  return { content: JSON.stringify({ type: "doc", content }), content_text: text.join("\n\n") };
}

/** Merges the notes into the first one and moves the others to the trash; Undo puts it all back. */
export async function mergeNotes(notes: Note[]) {
  const [first, ...rest] = notes;

  const now = Date.now();

  await changeEach(
    [{ note: first, patch: mergeBodies(notes) }, ...rest.map((note) => ({ note, patch: { trashed_at: now } }))],
    "undo.merged",
  );

  return rest.map((n) => n.id);
}
