import { z } from "zod";
import type { PaletteName } from "../notes/colors";

/** A note read from another app, before it becomes a Waraqa note. */
export type Imported = {
  title: string;
  /** Plain text, one line per paragraph (empty when the note is a checklist). */
  text: string;
  checklist: { text: string; checked: boolean }[] | null;
  color: PaletteName;
  pinned: boolean;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
  labels: string[];
};

// Google Keep (Google Takeout → Keep): one JSON file per note.

const KEEP_COLORS: Record<string, PaletteName> = {
  DEFAULT: "white",
  RED: "pink",
  PINK: "pink",
  ORANGE: "orange",
  BROWN: "orange",
  YELLOW: "yellow",
  GREEN: "green",
  TEAL: "green",
  BLUE: "blue",
  CERULEAN: "blue",
  DARK_BLUE: "blue",
  PURPLE: "purple",
  GRAY: "gray",
};

const KeepNote = z.object({
  title: z.string().catch(""),
  textContent: z.string().optional(),
  listContent: z.array(z.object({ text: z.string().catch(""), isChecked: z.boolean().catch(false) })).optional(),
  color: z.string().catch("DEFAULT"),
  isPinned: z.boolean().catch(false),
  isArchived: z.boolean().catch(false),
  isTrashed: z.boolean().catch(false),
  labels: z.array(z.object({ name: z.string() })).catch([]),
  createdTimestampUsec: z.number().optional(),
  userEditedTimestampUsec: z.number(),
});

/** A Keep note from its Takeout JSON; null for other files, and for notes in Keep's trash. */
export function fromKeep(json: unknown): Imported | null {
  const parsed = KeepNote.safeParse(json);

  if (!parsed.success || parsed.data.isTrashed || (parsed.data.textContent === undefined && !parsed.data.listContent)) {
    return null;
  }

  const k = parsed.data;

  const updatedAt = Math.floor(k.userEditedTimestampUsec / 1000);

  return {
    title: k.title.trim(),
    text: k.listContent ? "" : (k.textContent ?? ""),
    checklist: k.listContent?.map((i) => ({ text: i.text, checked: i.isChecked })) ?? null,
    color: KEEP_COLORS[k.color] ?? "white",
    pinned: k.isPinned,
    archived: k.isArchived,
    createdAt: k.createdTimestampUsec ? Math.floor(k.createdTimestampUsec / 1000) : updatedAt,
    updatedAt,
    labels: k.labels.map((l) => l.name.trim()).filter(Boolean),
  };
}

// Windows Sticky Notes: the Note table of its plum.sqlite.

const STICKY_COLORS: Record<string, PaletteName> = {
  Yellow: "yellow",
  Green: "green",
  Pink: "pink",
  Purple: "purple",
  Blue: "blue",
  Gray: "gray",
  Charcoal: "gray",
};

/** .NET ticks (100 ns since year 1) at the Unix epoch. */
const TICKS_AT_EPOCH = 621_355_968_000_000_000;

const ticksToMs = (ticks: unknown) =>
  typeof ticks === "number" && ticks > TICKS_AT_EPOCH ? Math.floor((ticks - TICKS_AT_EPOCH) / 10_000) : null;

// shortcut: the columns follow public descriptions of plum.sqlite, not a file checked here; only
// Text is required, so a changed layout imports text without colors or dates.
export const StickyRow = z.looseObject({
  Text: z.string().nullable(),
  Theme: z.string().nullable().optional(),
  CreatedAt: z.number().nullable().optional(),
  UpdatedAt: z.number().nullable().optional(),
  DeletedAt: z.number().nullable().optional(),
});

/** A Sticky Notes note from its database row; null when deleted or empty. */
export function fromStickyNotes(row: z.infer<typeof StickyRow>, now: number): Imported | null {
  // Each paragraph starts with "\id=<guid> ".
  const text = (row.Text ?? "")
    .split(/\r?\n/)
    .map((line) => line.replace(/^\\id=[0-9a-fA-F-]+ ?/, ""))
    .join("\n")
    .trim();

  if (!text || (row.DeletedAt ?? 0) > 0) {
    return null;
  }

  const updatedAt = ticksToMs(row.UpdatedAt) ?? now;

  return {
    title: "",
    text,
    checklist: null,
    color: STICKY_COLORS[row.Theme ?? ""] ?? "yellow",
    pinned: false,
    archived: false,
    createdAt: ticksToMs(row.CreatedAt) ?? updatedAt,
    updatedAt,
    labels: [],
  };
}

/** The ProseMirror body and plain text of an imported note (a Keep title becomes the first line). */
export function bodyOf(note: Imported): { content: object; text: string } {
  const p = (text: string) => (text ? { type: "paragraph", content: [{ type: "text", text }] } : { type: "paragraph" });

  const head = note.title ? [note.title] : [];

  if (note.checklist) {
    const items = note.checklist.map((i) => ({ type: "taskItem", attrs: { checked: i.checked }, content: [p(i.text)] }));

    return {
      content: { type: "doc", content: [...head.map(p), { type: "taskList", content: items }] },
      text: [...head, ...note.checklist.map((i) => i.text)].join("\n"),
    };
  }

  const lines = [...head, ...note.text.replace(/\r\n?/g, "\n").split("\n")];

  return { content: { type: "doc", content: lines.map(p) }, text: lines.join("\n") };
}
