import Database from "@tauri-apps/plugin-sql";
import { error as logError } from "@tauri-apps/plugin-log";
import { z } from "zod";

// Must match migrations::DB_URL in Rust. Loading it runs the migrations; all windows share one pool.
const DB_URL = "sqlite:notes.db";

const dbPromise = Database.load(DB_URL);

// The sql plugin can fail quietly, so every failure is logged (console + log file) and rethrown.
function fail(e: unknown, sql: string): never {
  const message = `SQL failed: ${String(e)} | ${sql}`;

  console.error(message);

  void logError(message);

  throw e instanceof Error ? e : new Error(String(e));
}

export async function execute(sql: string, params: unknown[] = []): Promise<void> {
  try {
    const db = await dbPromise;

    await db.execute(sql, params);
  } catch (e) {
    fail(e, sql);
  }
}

/** Runs a query and validates every row with `schema`. */
export async function select<S extends z.ZodType>(
  schema: S,
  sql: string,
  params: unknown[] = [],
): Promise<z.infer<S>[]> {
  try {
    const db = await dbPromise;

    const rows = await db.select<unknown[]>(sql, params);

    return z.array(schema).parse(rows);
  } catch (e) {
    return fail(e, sql);
  }
}

/** SQLite stores booleans as 0/1. */
export const sqlBool = z.number().transform((n) => n === 1);

/**
 * `UPDATE table SET <patch columns> WHERE keyColumn = id`. Only names in `allowed` reach the SQL text;
 * booleans are stored as 0/1.
 */
export async function update(
  table: string,
  keyColumn: string,
  id: string,
  patch: Record<string, unknown>,
  allowed: readonly string[],
) {
  const columns = Object.keys(patch).filter((k) => allowed.includes(k) && patch[k] !== undefined);

  if (columns.length === 0) {
    return;
  }

  const values = columns.map((k) => {
    const v = patch[k];

    return typeof v === "boolean" ? Number(v) : v;
  });

  const sets = columns.map((c, i) => `${c} = $${i + 1}`).join(", ");

  await execute(`UPDATE ${table} SET ${sets} WHERE ${keyColumn} = $${columns.length + 1}`, [...values, id]);
}
