import "server-only";
import { createClient, type ClickHouseClient } from "@clickhouse/client";
import { env } from "./env";

const g = globalThis as unknown as { __alphaCh?: ClickHouseClient };
export function ch(): ClickHouseClient {
  return (g.__alphaCh ??= createClient({ ...env.clickhouse, request_timeout: 20_000, clickhouse_settings: { date_time_input_format: "best_effort" } }));
}

export type EventRow = {
  ts?: string; // ISO; defaults to now
  test_id: string;
  session_id?: string;
  tester_id_hash?: string;
  source: "sdk" | "session" | "app";
  type: string;
  name: string;
  props?: Record<string, unknown>;
  user_agent?: string;
  bot_score?: number;
  audience?: "tester" | "real";
  country?: string;
  is_sample?: boolean;
};

/** Insert events. Values are sent as JSON rows (no SQL string building). */
export async function insertEvents(rows: EventRow[]) {
  if (!rows.length) return;
  await ch().insert({
    table: "events",
    format: "JSONEachRow",
    values: rows.map((r) => ({
      ts: (r.ts ? new Date(r.ts) : new Date()).toISOString().replace("T", " ").replace("Z", ""),
      test_id: r.test_id,
      session_id: r.session_id ?? "",
      tester_id_hash: r.tester_id_hash ?? "",
      source: r.source,
      type: r.type,
      name: r.name.slice(0, 200),
      props: JSON.stringify(r.props ?? {}).slice(0, 8000),
      user_agent: (r.user_agent ?? "").slice(0, 400),
      bot_score: r.bot_score ?? 0,
      audience: r.audience ?? "tester",
      country: (r.country ?? "").slice(0, 2).toUpperCase(),
      is_sample: r.is_sample ? 1 : 0,
    })),
  });
}

/** Fire-and-forget variant for request paths that must not fail on analytics. */
export function trackEvent(row: EventRow) {
  insertEvents([row]).catch((e) => console.error("[clickhouse] insert failed:", e instanceof Error ? e.message : e));
}

/** Parameterized query: use {name:Type} placeholders in SQL and pass query_params. */
export async function chQuery<T = Record<string, unknown>>(query: string, query_params: Record<string, unknown> = {}): Promise<T[]> {
  const r = await ch().query({ query, query_params, format: "JSONEachRow" });
  return r.json<T>();
}

export type MatchScoreRow = {
  test_id: string; tester_id_hash: string; score: number; similarity: number; insight: number;
  reliability: number; fresh_eyes: number; diversity: number; reasons: string[]; is_sample?: boolean;
};
export async function insertMatchScores(rows: MatchScoreRow[]) {
  if (!rows.length) return;
  await ch().insert({
    table: "match_scores",
    format: "JSONEachRow",
    values: rows.map((r) => ({ ...r, reasons: JSON.stringify(r.reasons), is_sample: r.is_sample ? 1 : 0 })),
  });
}
