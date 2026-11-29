import "server-only";
import { q, one } from "./db";
import { chQuery } from "./ch";

// Public live stats (HStats, judging). Real numbers exclude every is_sample row; sample numbers are
// returned separately and shown only in a labelled demo strip.

export type Totals = { matches: number; founders: number; testers: number; paidCredits: number; owedCredits: number; avgInsight: number | null; medianFirstFindingMin: number | null; tests: number };

async function totals(sample: boolean): Promise<Totals> {
  const r = await one<{ matches: number; founders: number; testers: number; paid: number; owed: number; avg: string | null; tests: number }>(
    `SELECT
       (SELECT count(*)::int FROM sessions WHERE status = 'done' AND is_sample = $1) AS matches,
       (SELECT count(*)::int FROM users WHERE role = 'founder' AND is_sample = $1) AS founders,
       (SELECT count(*)::int FROM users WHERE role = 'tester' AND is_sample = $1) AS testers,
       (SELECT COALESCE(sum(credits), 0)::int FROM payouts WHERE status = 'paid' AND is_sample = $1) AS paid,
       (SELECT COALESCE(sum(credits), 0)::int FROM payouts WHERE status = 'owed' AND is_sample = $1) AS owed,
       (SELECT avg(f.score)::numeric(4,1)::text FROM feedback f JOIN sessions s ON s.id = f.session_id WHERE s.is_sample = $1) AS avg,
       (SELECT count(*)::int FROM tests WHERE status IN ('live', 'closed') AND is_sample = $1) AS tests`,
    [sample],
  );
  // Median minutes from a test going live to its first finding (first feedback with an issue, or first issue).
  const med = await one<{ m: string | null }>(
    `SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY mins)::numeric(10,0)::text AS m FROM (
       SELECT EXTRACT(EPOCH FROM (min(i.created_at) - t.published_at)) / 60 AS mins
       FROM tests t JOIN issues i ON i.test_id = t.id
       WHERE t.published_at IS NOT NULL AND t.is_sample = $1 AND i.created_at >= t.published_at
       GROUP BY t.id, t.published_at) x`,
    [sample],
  );
  return {
    matches: r?.matches ?? 0, founders: r?.founders ?? 0, testers: r?.testers ?? 0, paidCredits: r?.paid ?? 0, owedCredits: r?.owed ?? 0,
    avgInsight: r?.avg ? Number(r.avg) : null, medianFirstFindingMin: med?.m ? Number(med.m) : null, tests: r?.tests ?? 0,
  };
}

export type ChannelRow = { channel: string; founders: number; testers: number };
async function channels(): Promise<ChannelRow[]> {
  return q<ChannelRow>(
    `SELECT channel, count(*) FILTER (WHERE role = 'founder')::int AS founders, count(*) FILTER (WHERE role = 'tester')::int AS testers
     FROM users WHERE is_sample = false GROUP BY channel ORDER BY count(*) DESC LIMIT 12`,
  );
}

export type RecentMatch = { at: string; credits: number; title: string; channel: string; category: string };
async function recentMatches(): Promise<RecentMatch[]> {
  return q<RecentMatch>(
    `SELECT s.finished_at AS at, COALESCE(p.credits, 0)::int AS credits, t.title, u.channel, t.category
     FROM sessions s JOIN tests t ON t.id = s.test_id JOIN users u ON u.id = s.tester_id
     LEFT JOIN payouts p ON p.test_id = s.test_id AND p.tester_id = s.tester_id
     WHERE s.status = 'done' AND s.is_sample = false ORDER BY s.finished_at DESC NULLS LAST LIMIT 8`,
  );
}

export type LiveMatch = { ts: string; test_id: string; who: string; score: number; reason: string; title: string };
async function liveMatching(): Promise<LiveMatch[]> {
  const rows = await chQuery<{ ts: string; test_id: string; tester_id_hash: string; score: number; reasons: string }>(
    `SELECT toString(ts) AS ts, test_id, tester_id_hash, score, reasons FROM match_scores WHERE is_sample = 0 ORDER BY ts DESC LIMIT 8`,
  ).catch(() => []);
  if (!rows.length) return [];
  const ids = [...new Set(rows.map((r) => r.test_id))].filter((x) => /^[0-9a-f-]{36}$/i.test(x));
  const titles = ids.length ? await q<{ id: string; title: string }>("SELECT id, title FROM tests WHERE id = ANY($1::uuid[])", [ids]) : [];
  return rows.filter((r) => titles.some((t) => t.id === r.test_id)).map((r) => {
    let reason = "";
    try { reason = (JSON.parse(r.reasons) as string[])[0] ?? ""; } catch {}
    return { ts: r.ts, test_id: r.test_id, who: `tester ${r.tester_id_hash.slice(0, 6)}`, score: Number(r.score) <= 1 ? Number(r.score) * 100 : Number(r.score), reason, title: titles.find((t) => t.id === r.test_id)?.title ?? "a test" };
  });
}

export type ChangeRow = { at: string; who: string; said: string; changed: string };
async function changes(): Promise<ChangeRow[]> {
  return q<ChangeRow>("SELECT at, who, said, changed FROM changelog WHERE is_sample = false ORDER BY at DESC LIMIT 20");
}

export async function publicStats() {
  const [real, sample, ch, recent, live, log] = await Promise.all([totals(false), totals(true), channels(), recentMatches(), liveMatching(), changes()]);
  return { real, sample, channels: ch, recent, live, changes: log, at: new Date().toISOString() };
}
