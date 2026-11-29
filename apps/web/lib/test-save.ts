import "server-only";
import { one, tx } from "./db";
import { HttpError } from "./http";
import { checkProductUrl, honestyRules, honestyAi } from "./ai/draft";
import { findOrCreateProduct } from "./sdk-detect";
import type { TestInputT } from "./test-input";

/** Create or update a test. Drafts skip the honesty checks; publishing (or saving a live test) enforces them. */
export async function saveTest(founderId: string, b: TestInputT, existingId?: string): Promise<{ id: string; status: string; warnings: string[]; problems?: string[] }> {
  try { checkProductUrl(b.product_url); } catch (e) { throw new HttpError(400, e instanceof Error ? e.message : "Invalid link"); }
  if (new Set(b.steps.map((s) => s.sdk_event)).size !== b.steps.length) throw new HttpError(400, "Each stage needs its own event name");

  const existing = existingId
    ? await one<{ id: string; status: string; product_id: string; published_at: string | null; taken: number }>(
        `SELECT t.id, t.status, t.product_id, t.published_at, (SELECT count(*)::int FROM sessions s WHERE s.test_id = t.id AND s.status <> 'abandoned') AS taken
         FROM tests t WHERE t.id = $1 AND t.founder_id = $2`, [existingId, founderId])
    : null;
  if (existingId && !existing) throw new HttpError(404, "Test not found");
  const goingLive = b.publish || existing?.status === "live" || existing?.status === "paused";
  const honesty = honestyRules({ ...b, steps: b.steps });
  if (goingLive) {
    if (!b.join_options.length) return { id: existingId ?? "", status: existing?.status ?? "draft", warnings: [], problems: ["Add at least one way for testers to open your product."] };
    if (!honesty.ok) return { id: existingId ?? "", status: existing?.status ?? "draft", warnings: honesty.warnings, problems: honesty.problems };
    const ai = await honestyAi({ ...b, steps: b.steps });
    if (ai.length) return { id: existingId ?? "", status: existing?.status ?? "draft", warnings: honesty.warnings, problems: ai };
  }
  if (existing && b.spots < existing.taken) throw new HttpError(409, `${existing.taken} testers have already joined, so you need at least ${existing.taken} spots.`);
  if (b.retest_of) {
    const own = await one("SELECT 1 FROM tests WHERE id = $1 AND founder_id = $2", [b.retest_of, founderId]);
    if (!own) throw new HttpError(404, "Original test not found");
  }

  let productId = existing?.product_id ?? null;
  if (!productId && b.product_id) productId = (await one<{ id: string }>("SELECT id FROM products WHERE id = $1 AND founder_id = $2", [b.product_id, founderId]))?.id ?? null;
  if (!productId) productId = (await findOrCreateProduct(founderId, b.product_url, b.product_name, b.category)).id;

  const status = existing ? (existing.status === "draft" && b.publish ? "live" : existing.status) : b.publish ? "live" : "draft";
  const verification_level = b.steps.some((s) => s.verification === "sdk") ? "sdk" : "recording";
  const cols = [
    b.title, b.product_url, b.summary, b.tester_profile, JSON.stringify(b.learning_goals), JSON.stringify(b.research), JSON.stringify(b.target_filters),
    b.platform, JSON.stringify(b.join_options), b.spots, b.budget_cap_credits, b.feedback_pool, b.first_finder_bonus, b.reward_type, b.perk_description,
    b.perk_value_eur, verification_level, b.est_minutes, b.days, b.category, status,
  ];

  const id = await tx(async (c) => {
    let testId = existingId;
    if (existing) {
      await c.query(
        `UPDATE tests SET title=$1, product_url=$2, summary=$3, tester_profile=$4, learning_goals=$5, research=$6, target_filters=$7, platform=$8,
           join_options=$9, spots=$10, budget_cap_credits=$11, feedback_pool=$12, first_finder_bonus=$13, reward_type=$14, perk_description=$15,
           perk_value_eur=$16, verification_level=$17, est_minutes=$18, days=$19, category=$20, status=$21,
           published_at = CASE WHEN $21 = 'live' AND published_at IS NULL THEN now() ELSE published_at END, embedding = NULL
         WHERE id = $22`,
        [...cols, existingId],
      );
    } else {
      testId = (await c.query<{ id: string }>(
        `INSERT INTO tests (title, product_url, summary, tester_profile, learning_goals, research, target_filters, platform, join_options, spots,
           budget_cap_credits, feedback_pool, first_finder_bonus, reward_type, perk_description, perk_value_eur, verification_level, est_minutes, days,
           category, status, founder_id, product_id, cover, retest_of, published_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25, CASE WHEN $21 = 'live' THEN now() END) RETURNING id`,
        [...cols, founderId, productId, JSON.stringify(b.cover_image ? { image: b.cover_image } : {}), b.retest_of],
      )).rows[0].id;
    }
    // Stages: update by id, insert new ones, remove the rest (never a stage a tester already reached).
    const old = (await c.query<{ id: string; reached: number }>(
      `SELECT st.id, (SELECT count(*)::int FROM step_completions sc WHERE sc.step_id = st.id) AS reached FROM steps st WHERE st.test_id = $1`, [testId])).rows;
    const keep = new Set(b.steps.map((s) => s.id).filter(Boolean));
    for (const o of old.filter((o) => !keep.has(o.id))) {
      if (o.reached > 0) throw new HttpError(409, "A stage that testers already reached can't be removed. Rename it or keep it.");
      await c.query("DELETE FROM steps WHERE id = $1", [o.id]);
    }
    await c.query("UPDATE steps SET ord = ord + 1000 WHERE test_id = $1", [testId]); // UNIQUE (test_id, ord): move out of the way before re-ordering
    for (const [i, s] of b.steps.entries()) {
      if (s.id && old.some((o) => o.id === s.id)) {
        await c.query(`UPDATE steps SET ord=$2, label=$3, description=$4, credits=$5, verification=$6, sdk_event=$7, day_offset=$8 WHERE id=$1`,
          [s.id, i + 1, s.label, s.description, s.credits, s.verification, s.sdk_event, s.day_offset]);
      } else {
        await c.query(`INSERT INTO steps (test_id, ord, label, description, credits, verification, sdk_event, day_offset) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [testId, i + 1, s.label, s.description, s.credits, s.verification, s.sdk_event, s.day_offset]);
      }
    }
    return testId!;
  });
  return { id, status, warnings: honesty.warnings };
}
