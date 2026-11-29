import "server-only";
import { q, one } from "./db";
import { chQuery } from "./ch";

// Read models for HImprove (D21–D23). ClickHouse queries are parameterized ({name:Type}).
// Product scope: events whose test_id is one of the product's tests, or that carry the product id
// (SDK events from real users use the product id as test_id and/or props.product_id).

export type Product = { id: string; name: string; url: string; repo_path: string | null; subscription: "free" | "continuous"; analyze_every: number; last_release: string | null; is_sample: boolean };

export async function founderProducts(founderId: string): Promise<Product[]> {
  return q<Product>(
    `SELECT id, name, url, repo_path, subscription, analyze_every, last_release, is_sample FROM products WHERE founder_id = $1 ORDER BY created_at DESC`,
    [founderId],
  );
}
export async function productTestIds(productId: string): Promise<string[]> {
  return (await q<{ id: string }>("SELECT id FROM tests WHERE product_id = $1", [productId])).map((r) => r.id);
}

const SCOPE = "(test_id IN {ids:Array(String)} OR test_id = {pid:String} OR JSONExtractString(props, 'product_id') = {pid:String})";
const USER = "if(tester_id_hash != '', tester_id_hash, session_id)";

export type Health = {
  lastHour: number; last24h: number; byType: { type: string; n: number }[]; topNames: { name: string; n: number }[];
  botShare: number; lastEvent: string | null; lastRelease: string | null; connected: boolean;
};

export async function eventHealth(productId: string, testIds: string[]): Promise<Health> {
  const params = { ids: testIds, pid: productId };
  const [agg] = await chQuery<{ last_hour: string; last_24h: string; bots: string; total7: string; last_ts: string; last_release: string }>(
    `SELECT
       countIf(ts > now() - INTERVAL 1 HOUR AND bot_score < 0.8) AS last_hour,
       countIf(ts > now() - INTERVAL 24 HOUR AND bot_score < 0.8) AS last_24h,
       countIf(bot_score >= 0.8) AS bots,
       count() AS total7,
       toString(max(ts)) AS last_ts,
       argMaxIf(name, ts, type = 'release') AS last_release
     FROM events WHERE ${SCOPE} AND source = 'sdk' AND ts > now() - INTERVAL 7 DAY`,
    params,
  );
  const byType = await chQuery<{ type: string; n: string }>(
    `SELECT type, count() AS n FROM events WHERE ${SCOPE} AND source = 'sdk' AND ts > now() - INTERVAL 24 HOUR AND bot_score < 0.8 GROUP BY type ORDER BY n DESC`,
    params,
  );
  const topNames = await chQuery<{ name: string; n: string }>(
    // A verified SDK step is written twice (ingest + verification), so steps count distinct users.
    `SELECT name, countIf(type != 'step') + uniqExactIf(${USER}, type = 'step') AS n FROM events
     WHERE ${SCOPE} AND source = 'sdk' AND type IN ('step', 'error', 'click') AND bot_score < 0.8
       AND ts > now() - INTERVAL 7 DAY GROUP BY name ORDER BY n DESC LIMIT 4`,
    params,
  );
  const total7 = Number(agg?.total7 ?? 0);
  return {
    lastHour: Number(agg?.last_hour ?? 0),
    last24h: Number(agg?.last_24h ?? 0),
    byType: byType.map((r) => ({ type: r.type, n: Number(r.n) })),
    topNames: topNames.map((r) => ({ name: r.name, n: Number(r.n) })),
    botShare: total7 ? Number(agg.bots) / total7 : 0,
    lastEvent: total7 ? agg.last_ts : null,
    lastRelease: agg?.last_release || null,
    connected: total7 > 0,
  };
}

export type FunnelRow = { step: string; label: string; real: number; tester: number; realN: number; testerN: number };

/** Real users (SDK, last 7 days) vs Alpha testers, % of people who reached each step. */
export async function funnelCompare(productId: string, testIds: string[]): Promise<{ rows: FunnelRow[]; realBase: number; testerBase: number }> {
  const steps = await q<{ sdk_event: string; label: string }>(
    `SELECT DISTINCT ON (s.sdk_event) s.sdk_event, s.label FROM steps s JOIN tests t ON t.id = s.test_id
     WHERE t.product_id = $1 AND s.sdk_event IS NOT NULL ORDER BY s.sdk_event, t.created_at DESC`,
    [productId],
  );
  const ordered = await q<{ sdk_event: string; ord: number }>(
    `SELECT s.sdk_event, min(s.ord)::int AS ord FROM steps s JOIN tests t ON t.id = s.test_id
     WHERE t.product_id = $1 AND s.sdk_event IS NOT NULL GROUP BY s.sdk_event ORDER BY ord`,
    [productId],
  );
  if (!ordered.length) return { rows: [], realBase: 0, testerBase: 0 };
  const names = ordered.map((o) => o.sdk_event);
  const counts = await chQuery<{ name: string; audience: string; n: string }>(
    `SELECT name, audience, uniqExact(${USER}) AS n FROM events
     WHERE ${SCOPE} AND type = 'step' AND name IN {names:Array(String)} AND bot_score < 0.8
       AND (audience = 'tester' OR ts > now() - INTERVAL 7 DAY)
     GROUP BY name, audience`,
    { ids: testIds, pid: productId, names },
  );
  const get = (name: string, aud: string) => Number(counts.find((c) => c.name === name && c.audience === aud)?.n ?? 0);
  const realBase = Math.max(0, ...names.map((n) => get(n, "real")));
  const testerBase = Math.max(0, ...names.map((n) => get(n, "tester")));
  const label = (e: string) => steps.find((s) => s.sdk_event === e)?.label ?? e;
  return {
    realBase,
    testerBase,
    rows: names.map((n) => ({
      step: n,
      label: label(n),
      realN: get(n, "real"),
      testerN: get(n, "tester"),
      real: realBase ? Math.round((get(n, "real") / realBase) * 100) : 0,
      tester: testerBase ? Math.round((get(n, "tester") / testerBase) * 100) : 0,
    })),
  };
}

export async function experiments(productId: string) {
  return q<{ key: string; variants: string[]; goal_step: string | null; status: string }>(
    "SELECT key, variants, goal_step, status FROM experiments WHERE product_id = $1 ORDER BY created_at",
    [productId],
  );
}

// ---- Pipeline ----
export type ImproveIssue = {
  id: string; ref: number; title: string; kind: "ui" | "ux" | "code"; severity: number;
  stage: "found" | "drafted" | "pr_open" | "retesting" | "verified"; evidence: { kind: string; text: string; session_id?: string; t?: number }[];
  fix_plan: string; diff: string; files: string[]; why: string; impact: string; is_sample: boolean; test_id: string | null;
  issue_count: number | null; updated_at: string; retest_id: string | null; pr_url: string | null;
};
export const STAGES = [
  { key: "found", label: "Found" },
  { key: "drafted", label: "Fix drafted" },
  { key: "pr_open", label: "PR open" },
  { key: "retesting", label: "Re-testing" },
  { key: "verified", label: "Verified" },
] as const;

export async function pipeline(productId: string): Promise<ImproveIssue[]> {
  return q<ImproveIssue>(
    `SELECT ii.id, ii.ref::int AS ref, ii.title, ii.kind, ii.severity, ii.stage, ii.evidence, ii.fix_plan, ii.diff, ii.files, ii.why, ii.impact,
            ii.is_sample, COALESCE(i.test_id, (SELECT id FROM tests WHERE product_id = ii.product_id ORDER BY created_at DESC LIMIT 1)) AS test_id,
            i.count AS issue_count, ii.updated_at, ii.retest_id, ii.pr_url
     FROM improve_issues ii LEFT JOIN issues i ON i.id = ii.issue_id
     WHERE ii.product_id = $1 ORDER BY ii.severity DESC, ii.updated_at DESC`,
    [productId],
  );
}

export async function lastImproveAnalysis(productId: string) {
  return one<{ id: string; trigger: string; created_at: string; result: { summary?: string; created?: number; updated?: number; is_sample?: boolean } }>(
    `SELECT id, trigger, created_at, result FROM analyses WHERE product_id = $1 AND result->>'kind' = 'improve' ORDER BY created_at DESC LIMIT 1`,
    [productId],
  );
}
