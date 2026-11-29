import "server-only";
import pg from "pg";

// One pool per process (survives Next dev hot reloads).
const g = globalThis as unknown as { __alphaPool?: pg.Pool };
export const pool: pg.Pool =
  g.__alphaPool ??
  (g.__alphaPool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 8, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000, query_timeout: 60_000 })); // connects on first query (builds need no secrets); fails after 10 s instead of hanging if the DB is unreachable

/** Parameterized query only. Never interpolate values into `text`. */
export async function q<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const r = await pool.query(text, params as unknown[]);
  return r.rows as T[];
}
export async function one<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await q<T>(text, params);
  return rows[0] ?? null;
}
export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const out = await fn(c);
    await c.query("COMMIT");
    return out;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
