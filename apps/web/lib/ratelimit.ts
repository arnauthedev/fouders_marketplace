import "server-only";
import { one } from "./db";
import { HttpError } from "./http";

/** Fixed-window limiter stored in Postgres. Throws 429 when exceeded. */
export async function rateLimit(bucket: string, limit: number, windowSec: number) {
  const row = await one<{ count: number }>(
    `INSERT INTO rate_limits (bucket, count, window_end) VALUES ($1, 1, now() + ($2 || ' seconds')::interval)
     ON CONFLICT (bucket) DO UPDATE SET
       count = CASE WHEN rate_limits.window_end < now() THEN 1 ELSE rate_limits.count + 1 END,
       window_end = CASE WHEN rate_limits.window_end < now() THEN now() + ($2 || ' seconds')::interval ELSE rate_limits.window_end END
     RETURNING count`,
    [bucket.slice(0, 200), String(windowSec)],
  );
  if ((row?.count ?? 0) > limit) throw new HttpError(429, "Too many requests, try again in a minute");
}
export function clientIp(headers: Headers): string {
  return (headers.get("x-forwarded-for")?.split(",")[0] ?? headers.get("x-real-ip") ?? "local").trim();
}
