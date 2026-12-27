import { z } from "zod";
import type { Doc, EntityType } from "./merge";

/** The unit of sync (CLAUDE.md §5.1). Storage never looks inside `payload`. */
export const Envelope = z.object({
  id: z.string(),
  // Any string: a type from a newer app version must reach the engine, which skips it.
  type: z.string(),
  hlc: z.string(),
  deleted: z.boolean(),
  encrypted: z.boolean(),
  payload: z.string(),
});

export type Envelope = z.infer<typeof Envelope>;

export const LogBatch = z.object({
  device_id: z.string(),
  seq: z.number().int().positive(),
  created_at: z.number(),
  changes: z.array(Envelope),
});

export type LogBatch = z.infer<typeof LogBatch>;

export const Snapshot = z.object({
  device_id: z.string(),
  created_at: z.number(),
  /** The last own log batch this snapshot includes. */
  seq: z.number().int().nonnegative(),
  read: z.record(z.string(), z.number()),
  entities: z.array(Envelope),
});

export type Snapshot = z.infer<typeof Snapshot>;

export const DeviceStatus = z.object({
  device_id: z.string(),
  name: z.string(),
  platform: z.string(),
  last_seen_at: z.number(),
  read: z.record(z.string(), z.number()),
});

export type DeviceStatus = z.infer<typeof DeviceStatus>;

const nullableString = z.string().nullable();

const nullableNumber = z.number().nullable();

const Clocks = z.record(z.string(), z.string());

/** Payload shapes, checked for every envelope that arrives from another device. */
const PAYLOADS = {
  note: z.object({
    title: z.string(),
    content: z.string(),
    contentText: z.string(),
    contentBase: nullableString,
    // Missing in payloads from older app versions.
    contentBases: z.array(z.string()).optional(),
    color: z.string(),
    textColor: nullableString,
    fontFamily: z.string(),
    fontSize: z.number(),
    groupId: nullableString,
    pinned: z.boolean(),
    // Left out when false (see store.ts), and by older app versions.
    locked: z.boolean().optional(),
    // Left out when false (see store.ts), and by older app versions.
    fillIn: z.boolean().optional(),
    // Left out while plain (see store.ts), and by older app versions.
    paper: z.string().optional(),
    // Left out until the note is moved in the manual sort, and by older app versions.
    sortOrder: z.number().optional(),
    archivedAt: nullableNumber,
    trashedAt: nullableNumber,
    createdAt: z.number(),
    updatedAt: z.number(),
    clocks: Clocks,
  }),
  group: z.object({
    name: z.string(),
    color: z.string(),
    sortOrder: z.number(),
    createdAt: z.number(),
    updatedAt: z.number(),
    clocks: Clocks,
  }),
  tag: z.object({
    name: z.string(),
    color: nullableString,
    createdAt: z.number(),
    updatedAt: z.number(),
    clocks: Clocks,
  }),
  reminder: z.object({
    noteId: z.string(),
    fireAt: z.number(),
    tz: z.string(),
    rrule: nullableString,
    snoozedUntil: nullableNumber,
    doneAt: nullableNumber,
    createdAt: z.number(),
    updatedAt: z.number(),
    clocks: Clocks,
  }),
  // Checked field by field (with defaults) where it's applied, like the local settings row.
  settings: z.looseObject({ clocks: Clocks }),
  // The passphrase-wrapped master key (JSON made in Rust); one field, so it can't merge half-and-half.
  keyring: z.object({ keyring: z.string(), clocks: Clocks }),
} satisfies Record<EntityType, z.ZodType>;

export const ENTITY_TYPES = Object.keys(PAYLOADS) as EntityType[];

export function isEntityType(type: string): type is EntityType {
  return Object.hasOwn(PAYLOADS, type);
}

export function toEnvelope(id: string, type: EntityType, doc: Doc): Envelope {
  const { deleted, ...fields } = doc.fields;

  const hlc = Object.values(doc.clocks).reduce((a, b) => (b > a ? b : a), "");

  return {
    id,
    type,
    hlc,
    deleted: deleted === true,
    encrypted: false,
    payload: JSON.stringify({ ...fields, clocks: doc.clocks }),
  };
}

/**
 * A note's tags travel as one field per tag, `tag:<tagId>: true`, each with its own clock, so
 * tags added or removed on different devices merge one by one. A removed tag is a clock without a field.
 */
export const TAG_FIELD = "tag:";

/** Throws if the payload doesn't match its type's shape. */
export function fromEnvelope(envelope: Envelope & { type: EntityType }): Doc {
  const raw: unknown = JSON.parse(envelope.payload);

  const { clocks, ...fields }: { clocks: Record<string, string> } & Record<string, unknown> =
    PAYLOADS[envelope.type].parse(raw);

  if (envelope.type === "note" && typeof raw === "object" && raw !== null) {
    for (const [key, value] of Object.entries(raw)) {
      if (key.startsWith(TAG_FIELD) && value === true) {
        fields[key] = true;
      }
    }
  }

  return { fields: { ...fields, deleted: envelope.deleted }, clocks };
}

export const logPath = (deviceId: string, seq: number) => `log/${deviceId}/${String(seq).padStart(10, "0")}.json`;
