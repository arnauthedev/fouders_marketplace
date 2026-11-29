import "server-only";
import { one, q } from "./db";
import { chQuery } from "./ch";

// Founder-side reads. Every function takes the founder id and filters on it in SQL (ownership check).

export type TestRow = {
  id: string; product_id: string; title: string; product_url: string; summary: string; tester_profile: string;
  learning_goals: string[]; spots: number; budget_cap_credits: number; feedback_pool: number; first_finder_bonus: number;
  reward_type: "cash" | "perk" | "choice"; perk_description: string; perk_value_eur: string; verification_level: string;
  est_minutes: number; days: number; offer_raise_pct: number; status: string; is_sample: boolean; category: string;
  platform: string; join_options: { kind: string; url?: string }[]; target_filters: Record<string, unknown>;
  created_at: string; published_at: string | null; product_name: string; subscription: string; analyze_every: number;
};

export async function ownedTest(founderId: string, testId: string): Promise<TestRow | null> {
  return one<TestRow>(
    `SELECT t.*, p.name AS product_name, p.subscription, p.analyze_every
     FROM tests t JOIN products p ON p.id = t.product_id WHERE t.id = $1 AND t.founder_id = $2`,
    [testId, founderId],
  );
}

export async function founderTests(founderId: string) {
  return q<{ id: string; title: string; status: string; product_name: string; created_at: string; is_sample: boolean; joined: number; spots: number }>(
    `SELECT t.id, t.title, t.status, p.name AS product_name, t.created_at, t.is_sample, t.spots,
            (SELECT count(*)::int FROM sessions s WHERE s.test_id = t.id) AS joined
     FROM tests t JOIN products p ON p.id = t.product_id WHERE t.founder_id = $1 ORDER BY t.created_at DESC`,
    [founderId],
  );
}

export type StepRow = { id: string; ord: number; label: string; description: string; credits: number; verification: string; sdk_event: string | null; day_offset: number };
export async function testSteps(testId: string) {
  return q<StepRow>("SELECT id, ord, label, description, credits, verification, sdk_event, day_offset FROM steps WHERE test_id = $1 ORDER BY ord", [testId]);
}

export type SessionListRow = {
  id: string; tester_id: string; name: string; status: string; started_at: string; live_at: string | null; finished_at: string | null;
  steps_done: number; score: string | null; credits: number; payout_status: string | null; country: string; is_sample: boolean;
  founder_review: string; test_id: string; test_title: string;
};
export async function testSessions(founderId: string, testId?: string, limit = 200) {
  return q<SessionListRow>(
    `SELECT s.id, s.tester_id, u.name, s.status, s.started_at, s.live_at, s.finished_at, s.country, s.is_sample, s.founder_review,
            t.id AS test_id, t.title AS test_title,
            (SELECT count(*)::int FROM step_completions sc WHERE sc.session_id = s.id AND sc.status = 'verified') AS steps_done,
            (SELECT score::text FROM feedback f WHERE f.session_id = s.id) AS score,
            COALESCE(pa.credits, 0)::int AS credits, pa.status AS payout_status
     FROM sessions s JOIN tests t ON t.id = s.test_id JOIN users u ON u.id = s.tester_id
     LEFT JOIN payouts pa ON pa.test_id = s.test_id AND pa.tester_id = s.tester_id
     WHERE t.founder_id = $1 AND ($2::uuid IS NULL OR t.id = $2::uuid)
     ORDER BY s.started_at DESC LIMIT $3`,
    [founderId, testId ?? null, limit],
  );
}

export type FunnelStep = { ord: number; label: string; key: string; reached: number; struggled: number };

/** Funnel per step. ClickHouse first (events type='step', audience tester); Postgres as fallback. */
export async function funnel(testId: string, steps: StepRow[]): Promise<{ rows: FunnelStep[]; source: "clickhouse" | "postgres" }> {
  const keyOf = (s: StepRow) => s.sdk_event ?? `step_${s.ord}`;
  const struggles = await q<{ ord: number; n: number }>(
    `SELECT (st->>'step')::int AS ord, count(DISTINCT s.id)::int AS n
     FROM sessions s, jsonb_array_elements(COALESCE(s.analysis->'struggles', '[]'::jsonb)) st
     WHERE s.test_id = $1 AND (st->>'step') ~ '^[0-9]+$' GROUP BY 1`,
    [testId],
  ).catch(() => []);
  const strug = new Map(struggles.map((r) => [r.ord, r.n]));
  let counts: Map<string, number> | null = null;
  let source: "clickhouse" | "postgres" = "clickhouse";
  try {
    const rows = await chQuery<{ name: string; n: string }>(
      `SELECT name, uniqExact(session_id) AS n FROM events
       WHERE test_id = {t:String} AND type = 'step' AND audience = 'tester' AND session_id != ''
       GROUP BY name`,
      { t: testId },
    );
    counts = new Map(rows.map((r) => [r.name, Number(r.n)]));
  } catch {
    counts = null;
  }
  // Postgres holds the verified truth; use it when ClickHouse is down or has no rows yet.
  const pg = await q<{ step_id: string; n: number }>(
    `SELECT sc.step_id, count(*)::int AS n FROM step_completions sc JOIN sessions s ON s.id = sc.session_id
     WHERE s.test_id = $1 AND sc.status = 'verified' GROUP BY sc.step_id`,
    [testId],
  );
  const pgMap = new Map(pg.map((r) => [r.step_id, r.n]));
  if (!counts || counts.size === 0) source = "postgres";
  return {
    source,
    rows: steps.map((s) => ({
      ord: s.ord,
      label: s.label,
      key: keyOf(s),
      reached: Math.max(source === "clickhouse" ? counts?.get(keyOf(s)) ?? 0 : 0, pgMap.get(s.id) ?? 0),
      struggled: strug.get(s.ord) ?? 0,
    })),
  };
}

export async function countries(testId: string) {
  return q<{ country: string; n: number }>(
    `SELECT COALESCE(NULLIF(s.country, ''), NULLIF(tp.country, ''), '··') AS country, count(*)::int AS n
     FROM sessions s LEFT JOIN tester_profiles tp ON tp.user_id = s.tester_id
     WHERE s.test_id = $1 GROUP BY 1 ORDER BY n DESC`,
    [testId],
  );
}

/** Weekday × 3-hour bucket heatmap of session activity (Berlin time). ClickHouse, Postgres fallback. */
export async function heatmap(testId: string): Promise<number[][]> {
  const grid = Array.from({ length: 7 }, () => Array(8).fill(0) as number[]);
  try {
    const rows = await chQuery<{ d: number; h: number; n: string }>(
      `SELECT toDayOfWeek(toTimeZone(ts, 'Europe/Berlin')) AS d, intDiv(toHour(toTimeZone(ts, 'Europe/Berlin')), 3) AS h, uniqExact(session_id) AS n
       FROM events WHERE test_id = {t:String} AND audience = 'tester' AND session_id != '' GROUP BY d, h`,
      { t: testId },
    );
    for (const r of rows) grid[Number(r.d) - 1][Number(r.h)] += Number(r.n);
    if (rows.length) return grid;
  } catch {}
  const rows = await q<{ d: number; h: number; n: number }>(
    `SELECT EXTRACT(ISODOW FROM started_at AT TIME ZONE 'Europe/Berlin')::int AS d,
            (EXTRACT(HOUR FROM started_at AT TIME ZONE 'Europe/Berlin')::int / 3) AS h, count(*)::int AS n
     FROM sessions WHERE test_id = $1 GROUP BY 1, 2`,
    [testId],
  );
  for (const r of rows) grid[r.d - 1][r.h] += r.n;
  return grid;
}

export async function testKpis(testId: string) {
  return one<{
    joined: number; finished: number; in_progress: number; steps_verified: number; earned: number; owed: number; owed_n: number; paid: number;
    avg_insight: string | null; feedback_n: number; seconds: number;
  }>(
    `SELECT
      (SELECT count(*)::int FROM sessions WHERE test_id = $1) AS joined,
      (SELECT count(*)::int FROM sessions WHERE test_id = $1 AND status = 'done') AS finished,
      (SELECT count(*)::int FROM sessions WHERE test_id = $1 AND status IN ('joined','live','feedback')) AS in_progress,
      (SELECT count(*)::int FROM step_completions sc JOIN sessions s ON s.id = sc.session_id WHERE s.test_id = $1 AND sc.status = 'verified') AS steps_verified,
      (SELECT COALESCE(sum(credits),0)::int FROM payouts WHERE test_id = $1) AS earned,
      (SELECT COALESCE(sum(credits),0)::int FROM payouts WHERE test_id = $1 AND status = 'owed') AS owed,
      (SELECT count(*)::int FROM payouts WHERE test_id = $1 AND status = 'owed' AND credits > 0) AS owed_n,
      (SELECT COALESCE(sum(credits),0)::int FROM payouts WHERE test_id = $1 AND status = 'paid') AS paid,
      (SELECT round(avg(LEAST(10, GREATEST(0, f.score + f.founder_adjustment))), 1)::text FROM feedback f JOIN sessions s ON s.id = f.session_id WHERE s.test_id = $1 AND f.score IS NOT NULL) AS avg_insight,
      (SELECT count(*)::int FROM feedback f JOIN sessions s ON s.id = f.session_id WHERE s.test_id = $1) AS feedback_n,
      (SELECT COALESCE(sum(LEAST(EXTRACT(EPOCH FROM (COALESCE(finished_at, now()) - live_at)), 5400)),0)::int FROM sessions
         WHERE test_id = $1 AND live_at IS NOT NULL AND (finished_at IS NOT NULL OR live_at > now() - interval '3 hours')) AS seconds`,
    [testId],
  );
}

export async function rankedIssues(testId: string, limit = 8) {
  return q<{ id: string; title: string; detail: string; severity: number; count: number; quotes: { session_id?: string; text: string }[]; moments: { session_id: string; t: number; label: string }[]; first_finder_session_id: string | null; first_finder_name: string | null; public_known: boolean; suggested_fix: string; is_sample: boolean }>(
    `SELECT i.*, u.name AS first_finder_name FROM issues i
     LEFT JOIN sessions s ON s.id = i.first_finder_session_id LEFT JOIN users u ON u.id = s.tester_id
     WHERE i.test_id = $1 ORDER BY i.count * i.severity DESC, i.created_at ASC LIMIT $2`,
    [testId, limit],
  );
}

export async function improveStages(productId: string) {
  return q<{ stage: string; n: number }>("SELECT stage, count(*)::int AS n FROM improve_issues WHERE product_id = $1 GROUP BY stage", [productId]);
}

export async function latestAnalysis(testId: string) {
  return one<{ id: string; result: FindingsResult; created_at: string; sessions_seen: number; status: string; trigger: string }>(
    "SELECT id, result, created_at, sessions_seen, status, trigger FROM analyses WHERE test_id = $1 AND status = 'done' AND COALESCE(result->>'kind', 'findings') = 'findings' ORDER BY created_at DESC LIMIT 1",
    [testId],
  );
}

export type FindingsResult = {
  summary?: string;
  findings?: { title: string; evidence: string; tag: string; severity?: number }[];
  moment?: { session_id: string; t: number; label: string; quote?: string; who?: string; hit?: string } | null;
};

/** Best struggle clip when no AI analysis exists yet. */
export async function topStruggle(testId: string) {
  return one<{ session_id: string; t: number; label: string; severity: number; name: string }>(
    `SELECT s.id AS session_id, (st->>'t')::float AS t, st->>'label' AS label, COALESCE((st->>'severity')::int, 1) AS severity, u.name
     FROM sessions s JOIN users u ON u.id = s.tester_id, jsonb_array_elements(COALESCE(s.analysis->'struggles', '[]'::jsonb)) st
     WHERE s.test_id = $1 AND (st->>'t') IS NOT NULL AND NOT s.recording_deleted AND s.recording_key IS NOT NULL
     ORDER BY severity DESC, s.finished_at DESC NULLS LAST LIMIT 1`,
    [testId],
  ).catch(() => null);
}

export async function matchingTesterCount(filters: { devices?: string[]; languages?: string[]; countries?: string[]; general?: boolean }) {
  const r = await one<{ n: number; avg: string | null }>(
    `SELECT count(*)::int AS n, round(avg(NULLIF(avg_insight, 0)), 1)::text AS avg FROM tester_profiles tp JOIN users u ON u.id = tp.user_id
     WHERE u.role = 'tester'
       AND ($1::boolean OR cardinality($2::text[]) = 0 OR tp.devices && $2::text[])
       AND ($1::boolean OR cardinality($3::text[]) = 0 OR tp.languages && $3::text[])
       AND ($1::boolean OR cardinality($4::text[]) = 0 OR tp.country = ANY($4::text[]))`,
    [!!filters.general, filters.devices ?? [], filters.languages ?? [], (filters.countries ?? []).map((c) => c.toUpperCase())],
  );
  return { n: r?.n ?? 0, avgInsight: r?.avg ? Number(r.avg) : null };
}

/** Funnel ends that are not steps: joined → started → (steps) → gave feedback. */
export async function funnelEnds(testId: string) {
  return (await one<{ joined: number; started: number; feedback: number }>(
    `SELECT count(*)::int AS joined, count(*) FILTER (WHERE live_at IS NOT NULL)::int AS started,
            (SELECT count(*)::int FROM feedback f JOIN sessions s2 ON s2.id = f.session_id WHERE s2.test_id = $1) AS feedback
     FROM sessions WHERE test_id = $1`,
    [testId],
  )) ?? { joined: 0, started: 0, feedback: 0 };
}

export type CountryStat = { country: string; n: number; finished: number; avg_insight: number | null };
/** Testers per country with completion and insight (geography map). */
export async function countryStats(testId: string): Promise<CountryStat[]> {
  const rows = await q<{ country: string; n: number; finished: number; avg: string | null }>(
    `SELECT COALESCE(NULLIF(s.country, ''), NULLIF(tp.country, ''), '··') AS country, count(*)::int AS n,
            count(*) FILTER (WHERE s.status = 'done')::int AS finished,
            round(avg(LEAST(10, GREATEST(0, f.score + f.founder_adjustment))) FILTER (WHERE f.score IS NOT NULL), 1)::text AS avg
     FROM sessions s LEFT JOIN tester_profiles tp ON tp.user_id = s.tester_id LEFT JOIN feedback f ON f.session_id = s.id
     WHERE s.test_id = $1 GROUP BY 1 ORDER BY n DESC`,
    [testId],
  );
  return rows.map((r) => ({ country: r.country.toUpperCase(), n: r.n, finished: r.finished, avg_insight: r.avg == null ? null : Number(r.avg) }));
}

export type SessionMedia = { id: string; has_rec: boolean; struggles: { t: number; label: string; severity: number }[]; summary: string | null };
/** Recording availability and struggle moments per session (Sessions tab player). */
export async function sessionMedia(testId: string): Promise<Map<string, SessionMedia>> {
  const rows = await q<{ id: string; has_rec: boolean; struggles: unknown; summary: string | null }>(
    `SELECT id, (recording_key IS NOT NULL AND NOT recording_deleted) AS has_rec, analysis->'struggles' AS struggles, analysis->>'summary' AS summary
     FROM sessions WHERE test_id = $1`,
    [testId],
  );
  return new Map(rows.map((r) => [r.id, {
    id: r.id, has_rec: r.has_rec, summary: r.summary,
    struggles: (Array.isArray(r.struggles) ? r.struggles : [])
      .filter((s): s is { t: number; label?: string; severity?: number } => !!s && typeof s === "object" && Number.isFinite(Number((s as { t?: unknown }).t)))
      .map((s) => ({ t: Number(s.t), label: String(s.label ?? "Struggle").slice(0, 120), severity: Number(s.severity ?? 1) || 1 }))
      .sort((a, b) => a.t - b.t),
  }]));
}

/** Sessions started per day (Berlin), last 30 days. */
export async function sessionsPerDay(testId: string) {
  return q<{ day: string; n: number }>(
    `SELECT to_char(date_trunc('day', started_at AT TIME ZONE 'Europe/Berlin'), 'YYYY-MM-DD') AS day, count(*)::int AS n
     FROM sessions WHERE test_id = $1 AND started_at > now() - interval '30 days' GROUP BY 1 ORDER BY 1`,
    [testId],
  );
}

/** Insight scores bucketed 0–2, 2–4 … 8–10. */
export async function insightDistribution(testId: string) {
  const rows = await q<{ b: number; n: number }>(
    `SELECT LEAST(4, floor(LEAST(10, GREATEST(0, f.score + f.founder_adjustment)) / 2))::int AS b, count(*)::int AS n
     FROM feedback f JOIN sessions s ON s.id = f.session_id WHERE s.test_id = $1 AND f.score IS NOT NULL GROUP BY 1`,
    [testId],
  );
  const m = new Map(rows.map((r) => [r.b, r.n]));
  return ["0–2", "2–4", "4–6", "6–8", "8–10"].map((label, b) => ({ label, n: m.get(b) ?? 0 }));
}
