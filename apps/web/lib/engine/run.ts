import "server-only";
import { createHash } from "node:crypto";
import { one, q, tx } from "../db";
import { embed, cosine } from "../ai/gemini";
import { WEIGHTS, MIN_FIT_SCORE, REQUIRED_CONSENTS, CONCURRENCY_CAP, MAX_TZ_GAP_HOURS, EXCLUDE_PREVIOUSLY_MATCHED, RERANK_TOP, COHORT, MAX_SHORTLIST } from "./config.ts";
import { applyFilters, blockedTermsFor } from "./filters.ts";
import { candText, specText, scoreCandidate, semanticFromCosine, keywordSimilarity, templateReason, pickCohort, domainOverlap } from "./scoring.ts";
import { budgetPlan } from "./budget.ts";
import { rerank } from "./rerank";
import type { Cand, Spec } from "./types.ts";

type Row = Omit<Cand, "formats" | "matched_founders" | "proven"> & { formats: string[]; matched_founders: string[]; embedding: number[] | null; embedding_hash: string };

const CAND_SQL = `
  SELECT u.id, split_part(u.name, ' ', 1) AS first_name, o.role, o.company, o.seniority, o.domains, o.skills, o.tools, o.pain_points, o.formats, o.timezone,
         o.hours_per_week, o.embedding, o.embedding_hash, o.quality,
         (SELECT count(*)::int FROM tester_consents k WHERE k.user_id = u.id) AS consent_count,
         (SELECT score FROM tester_sample_tasks s WHERE s.user_id = u.id) AS sample_score,
         (SELECT avg(rating)::float FROM tester_ratings r WHERE r.tester_id = u.id) AS rating_avg,
         (SELECT count(*)::int FROM tester_ratings r WHERE r.tester_id = u.id) AS ratings_n,
         (SELECT count(*)::int FROM test_matches m WHERE m.tester_id = u.id AND m.status IN ('completed','rated')) AS completed,
         (SELECT count(*)::int FROM test_matches m WHERE m.tester_id = u.id AND m.status <> 'shortlisted') AS invited,
         (SELECT count(*)::int FROM test_matches m WHERE m.tester_id = u.id AND m.status IN ('accepted','declined','completed','rated')) AS responded,
         (SELECT count(*)::int FROM test_matches m WHERE m.tester_id = u.id AND m.status IN ('invited','accepted')) AS active_matches,
         (SELECT COALESCE(array_agg(DISTINCT b.founder_id::text), '{}') FROM test_matches m JOIN test_briefs b ON b.id = m.brief_id
           WHERE m.tester_id = u.id AND m.status <> 'shortlisted' AND b.id <> $2) AS matched_founders
  FROM users u JOIN tester_onboarding o ON o.user_id = u.id
  WHERE u.role = 'tester' AND o.status = 'active' AND NOT o.paused AND u.is_sample = $1`;

async function embedOnce(text: string): Promise<number[] | null> {
  for (let i = 0; i < 2; i++) {
    try {
      const v = await embed(text);
      if (v.length) return v;
    } catch {}
  }
  return null;
}

async function testerEmbedding(r: Row, c: Cand): Promise<{ v: number[] | null; fresh: boolean }> {
  const text = candText(c);
  const hash = createHash("sha256").update(text).digest("hex").slice(0, 16);
  if (r.embedding?.length && r.embedding_hash === hash) return { v: r.embedding, fresh: false };
  const v = await embedOnce(text);
  if (v) await q("UPDATE tester_onboarding SET embedding = $2, embedding_hash = $3 WHERE user_id = $1", [r.id, v, hash]);
  return { v, fresh: true };
}

/** Runs the whole pipeline for a confirmed brief and stores the shortlist. Throws only on programming/DB errors; AI failures fall back. */
export async function runMatching(briefId: string) {
  const brief = await one<{ id: string; founder_id: string; spec: Spec; is_sample: boolean }>("SELECT id, founder_id, spec, is_sample FROM test_briefs WHERE id = $1", [briefId]);
  if (!brief) throw new Error("brief not found");
  const spec = brief.spec;
  const plan = budgetPlan({ budget_eur: spec.budget.total_eur, reward_eur: spec.reward_eur, est_minutes: spec.est_minutes, desired_count: spec.tester_count });
  const target = Math.max(1, plan.target);

  // Stage 1: hard filters (status/consents in SQL + pure filters).
  const rows = await q<Row>(CAND_SQL, [brief.is_sample, briefId]);
  const cands: { r: Row; c: Cand }[] = rows.map((r) => ({ r, c: { ...r, proven: r.completed > 0 || r.ratings_n > 0 } }));
  const { passed, excluded } = applyFilters(cands.map((x) => x.c), {
    founderId: brief.founder_id, spec, concurrencyCap: CONCURRENCY_CAP, maxTzGapHours: MAX_TZ_GAP_HOURS, excludePreviouslyMatched: EXCLUDE_PREVIOUSLY_MATCHED,
    requiredConsents: REQUIRED_CONSENTS, blockedTerms: blockedTermsFor(spec),
  });
  const byId = new Map(cands.map((x) => [x.c.id, x]));

  // Stage 2: fit score. Embeddings with a keyword fallback per tester.
  const specVec = await embedOnce(specText(spec));
  let embeddedOk = 0, fallbacks = 0;
  const scored: { c: Cand; score: number; parts: ReturnType<typeof scoreCandidate>["parts"] }[] = [];
  for (let i = 0; i < passed.length; i += 5) {
    await Promise.all(passed.slice(i, i + 5).map(async (c) => {
      let semantic: number;
      const e = specVec ? await testerEmbedding(byId.get(c.id)!.r, c) : { v: null, fresh: false };
      if (specVec && e.v) { semantic = semanticFromCosine(cosine(specVec, e.v)); embeddedOk++; }
      else { semantic = keywordSimilarity(specText(spec), candText(c)); fallbacks++; }
      scored.push({ c, ...scoreCandidate(c, spec, semantic, WEIGHTS) });
    }));
  }
  scored.sort((a, b) => b.score - a.score);

  // Stage 3: Gemini rerank of the top N (numeric ranking if it fails).
  const rr = await rerank(spec, scored.slice(0, RERANK_TOP).map((s) => ({ c: s.c, score: s.score })));
  const items = scored.map((s) => {
    const r = rr?.get(s.c.id);
    const score = Math.max(0, Math.min(100, s.score + (r?.adjust ?? 0)));
    return { ...s, score, reason: r?.reason || templateReason(s.c, s.parts), risk: r?.risk ?? "", reranked: !!r };
  }).sort((a, b) => b.score - a.score);

  // Stage 4: cohort mix, then 5: store the shortlist.
  const qualified = items.filter((i) => i.score >= MIN_FIT_SCORE);
  const picks = pickCohort(qualified.map((i) => ({ id: i.c.id, score: i.score, proven: i.c.proven, domainOverlap: domainOverlap(i.c, spec) })), target, COHORT, MAX_SHORTLIST);
  const pickMap = new Map(picks.map((p) => [p.id, p]));
  const thin = qualified.length < target;

  await tx(async (c) => {
    await c.query("DELETE FROM test_matches WHERE brief_id = $1 AND status = 'shortlisted'", [briefId]);
    for (const p of picks) {
      const i = items.find((x) => x.c.id === p.id)!;
      await c.query(
        `INSERT INTO test_matches (brief_id, tester_id, score, breakdown, reason, risk, slot, approved, is_sample) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (brief_id, tester_id) DO NOTHING`,
        [briefId, p.id, i.score, JSON.stringify(i.parts), i.reason, i.risk, p.slot, p.primary, brief.is_sample],
      );
    }
    await c.query("UPDATE test_briefs SET status = 'shortlist', thin_pool = $2, match_error = '', updated_at = now() WHERE id = $1", [briefId, thin]);
    const reasons: Record<string, number> = {};
    for (const e of excluded) reasons[e.reason] = (reasons[e.reason] ?? 0) + 1;
    await c.query(
      "INSERT INTO engine_runs (brief_id, kind, inputs, stats, results) VALUES ($1, 'match', $2, $3, $4)",
      [
        briefId,
        JSON.stringify({ spec, weights: WEIGHTS, cohort: COHORT, concurrencyCap: CONCURRENCY_CAP, target, rewardEur: plan.reward_eur }),
        JSON.stringify({ pool: rows.length, excluded: excluded.length, excludedByReason: reasons, passed: passed.length, qualified: qualified.length, minFit: MIN_FIT_SCORE, embedded: embeddedOk, embeddingFallbacks: fallbacks, rerank: rr ? "gemini" : "numeric fallback", thinPool: thin, target }),
        JSON.stringify([
          ...items.map((i) => ({ tester_id: i.c.id, name: i.c.first_name, role: i.c.role, score: i.score, parts: i.parts, reason: i.reason, risk: i.risk, picked: pickMap.has(i.c.id) ? (pickMap.get(i.c.id)!.primary ? "primary" : "reserve") : i.score < MIN_FIT_SCORE ? "below minimum fit" : "no", slot: pickMap.get(i.c.id)?.slot ?? null })),
          ...excluded.map((e) => ({ tester_id: e.id, name: byId.get(e.id)?.c.first_name, role: byId.get(e.id)?.c.role, excluded: e.reason })),
        ]),
      ],
    );
  });
  return { picks: picks.length, thin, passed: passed.length };
}

/** Runs matching and records a failure on the brief instead of leaving it stuck in 'matching'. */
export async function runMatchingSafe(briefId: string) {
  try {
    return await runMatching(briefId);
  } catch (e) {
    console.error("[engine] run failed:", e instanceof Error ? e.message : e);
    await q("UPDATE test_briefs SET status = 'confirmed', match_error = $2, updated_at = now() WHERE id = $1", [briefId, "Matching failed. Try again in a moment."]);
    return null;
  }
}
