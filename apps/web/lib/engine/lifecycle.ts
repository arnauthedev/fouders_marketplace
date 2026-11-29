import "server-only";
import { one, q, tx } from "../db";
import { HttpError } from "../http";
import { env } from "../env";
import { sendTesterMail } from "../mail";
import { checkProductUrl } from "../ai/draft";
import { findOrCreateProduct } from "../sdk-detect";
import { budgetPlan } from "./budget.ts";
import { INVITE_DEADLINE_DAYS_DEFAULT } from "./config.ts";
import type { Spec } from "./types.ts";

type Brief = { id: string; founder_id: string; spec: Spec; status: string; test_id: string | null; is_sample: boolean };
const getBrief = (id: string) => one<Brief>("SELECT id, founder_id, spec, status, test_id, is_sample FROM test_briefs WHERE id = $1", [id]);

export const rewardCredits = (spec: Spec) => Math.round(budgetPlan({ budget_eur: spec.budget.total_eur, reward_eur: spec.reward_eur, est_minutes: spec.est_minutes, desired_count: spec.tester_count }).reward_eur * 10);

// ---- Invites ----
async function inviteRows(briefId: string, matchIds: string[]) {
  if (!matchIds.length) return 0;
  const b = await getBrief(briefId);
  if (!b?.test_id) throw new HttpError(409, "Launch the test first");
  const days = b.spec.budget.timeline_days ?? INVITE_DEADLINE_DAYS_DEFAULT;
  const rows = await q<{ id: string; tester_id: string }>(
    `UPDATE test_matches SET status = 'invited', invited_at = now(), deadline_at = now() + ($3 || ' days')::interval, test_id = $2
     WHERE id = ANY($1::uuid[]) AND status = 'shortlisted' RETURNING id, tester_id`,
    [matchIds, b.test_id, String(days)],
  );
  const plan = budgetPlan({ budget_eur: b.spec.budget.total_eur, reward_eur: b.spec.reward_eur, est_minutes: b.spec.est_minutes, desired_count: b.spec.tester_count });
  for (const r of rows) {
    const u = await one<{ email: string; name: string }>("SELECT email, name FROM users WHERE id = $1", [r.tester_id]);
    if (!u || b.is_sample) continue; // never email sample testers
    await sendTesterMail(
      u.email,
      `A founder invited you to test ${b.spec.product.name || "a new product"}`,
      `Hi ${u.name.split(" ")[0] || "there"},\n\nA founder picked you to test ${b.spec.product.name || "their product"}. It takes about ${plan.est_minutes} minutes and the reward is ${rewardCredits(b.spec)} Alpha credits (€${plan.reward_eur.toFixed(2)}), paid by the founder directly. Reply by ${new Date(Date.now() + days * 86_400_000).toDateString()}.\n\nSee why you were picked and accept or decline: ${env.appUrl}/t/invites\n\nAlpha`,
    );
  }
  return rows.length;
}

/** Fills open slots from the best remaining candidates (approved first). Called after a decline or timeout. */
export async function refill(briefId: string): Promise<{ invited: number; exhausted: boolean }> {
  const b = await getBrief(briefId);
  if (!b || b.status !== "launched") return { invited: 0, exhausted: false };
  const plan = budgetPlan({ budget_eur: b.spec.budget.total_eur, reward_eur: b.spec.reward_eur, est_minutes: b.spec.est_minutes, desired_count: b.spec.tester_count });
  const filled = (await one<{ n: number }>("SELECT count(*)::int AS n FROM test_matches WHERE brief_id = $1 AND status IN ('invited','accepted','completed','rated')", [briefId]))!.n;
  const need = Math.max(0, plan.target - filled);
  if (!need) return { invited: 0, exhausted: false };
  const next = await q<{ id: string }>(
    `SELECT m.id FROM test_matches m JOIN tester_onboarding o ON o.user_id = m.tester_id
     WHERE m.brief_id = $1 AND m.status = 'shortlisted' AND o.status = 'active' AND NOT o.paused
       AND (SELECT count(*) FROM test_matches x WHERE x.tester_id = m.tester_id AND x.status IN ('invited','accepted')) < 3
     ORDER BY m.approved DESC, m.score DESC LIMIT $2`,
    [briefId, need],
  );
  const invited = await inviteRows(briefId, next.map((n) => n.id));
  const exhausted = invited < need;
  if (exhausted) await q("UPDATE test_briefs SET thin_pool = true WHERE id = $1", [briefId]);
  await q("INSERT INTO engine_runs (brief_id, kind, inputs, stats, results) VALUES ($1, 'refill', $2, $3, '[]')", [briefId, JSON.stringify({ need }), JSON.stringify({ invited, exhausted })]);
  return { invited, exhausted };
}

// ---- Launch: creates the real test (existing tables, invite-only) and invites the approved shortlist ----
export async function launchBrief(briefId: string, founderId: string) {
  const b = await getBrief(briefId);
  if (!b || b.founder_id !== founderId) throw new HttpError(404, "Brief not found");
  if (b.status === "launched") return { testId: b.test_id! };
  if (b.status !== "shortlist") throw new HttpError(409, "The shortlist isn't ready yet");
  const s = b.spec;
  let url: URL;
  try { url = checkProductUrl(s.product.url).url; } catch (e) { throw new HttpError(400, e instanceof Error ? e.message : "Add your product link"); }
  if (!s.product.name.trim()) throw new HttpError(400, "Add your product name");
  const plan = budgetPlan({ budget_eur: s.budget.total_eur, reward_eur: s.reward_eur, est_minutes: s.est_minutes, desired_count: s.tester_count });
  if (!plan.covers) throw new HttpError(409, "Your budget doesn't cover this many testers. Adjust the spec first.");
  const approved = await q<{ id: string }>("SELECT id FROM test_matches WHERE brief_id = $1 AND status = 'shortlisted' AND approved ORDER BY score DESC", [briefId]);
  if (!approved.length) throw new HttpError(400, "Tick at least one tester to invite");

  const reward = plan.reward_eur * 10; // credits per tester
  const stepsTotal = Math.max(3, Math.round(reward * 0.6));
  const weights = [0.2, 0.4, 0.4];
  const credits = weights.map((w) => Math.max(1, Math.round(stepsTotal * w)));
  const feedbackPool = Math.max(0, Math.round(reward - credits.reduce((a, c) => a + c, 0)));
  const goal = s.goal.trim().slice(0, 120);
  const labels = [
    [`Open ${s.product.name} and get started`, "Sign up or open the first screen, the way a new user would."],
    [`Try the main task: ${goal || "the core feature"}`, "Do the thing the product is for, talking through what you expect."],
    ["Explore one more area and note what blocked you", "Anything confusing, slow or missing."],
  ];
  const testId = await tx(async (c) => {
    const lock = (await c.query<{ status: string }>("SELECT status FROM test_briefs WHERE id = $1 FOR UPDATE", [briefId])).rows[0];
    if (lock.status === "launched") return null;
    const product = await findOrCreateProduct(founderId, url.href, s.product.name.slice(0, 100), (s.target.domain || "general").toLowerCase().slice(0, 40));
    const t = (await c.query<{ id: string }>(
      `INSERT INTO tests (founder_id, product_id, title, product_url, summary, tester_profile, learning_goals, platform, spots, budget_cap_credits, feedback_pool, reward_type,
         est_minutes, days, category, status, matching_mode, published_at, is_sample)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'cash',$12,$13,$14,'live','invite',now(),$15) RETURNING id`,
      [founderId, product.id, `${s.product.name}: ${goal || "beta test"}`.slice(0, 160), url.href, s.product.what, [s.target.role, s.target.domain, ...s.target.behaviours].filter(Boolean).join(", ").slice(0, 400),
        JSON.stringify(s.goal ? [s.goal] : []), s.product.platform || "web", plan.target, plan.target * reward, feedbackPool, plan.est_minutes, Math.min(14, s.budget.timeline_days ?? 3),
        (s.target.domain || "general").toLowerCase().slice(0, 40), b.is_sample],
    )).rows[0];
    for (let i = 0; i < 3; i++) {
      await c.query("INSERT INTO steps (test_id, ord, label, description, credits, verification, sdk_event) VALUES ($1,$2,$3,$4,$5,'recording',$6)", [t.id, i + 1, labels[i][0].slice(0, 160), labels[i][1], credits[i], `step_${i + 1}`]);
    }
    await c.query("UPDATE test_briefs SET status = 'launched', test_id = $2, updated_at = now() WHERE id = $1", [briefId, t.id]);
    return t.id;
  });
  if (!testId) return { testId: (await getBrief(briefId))!.test_id! };
  const toInvite = approved.slice(0, plan.target).map((a) => a.id);
  await inviteRows(briefId, toInvite);
  await q("UPDATE test_matches SET test_id = $2 WHERE brief_id = $1", [briefId, testId]);
  return { testId, invited: toInvite.length };
}

// ---- Tester responses ----
export async function acceptMatch(matchId: string, testerId: string) {
  return tx(async (c) => {
    const m = (await c.query<{ id: string; test_id: string; status: string; deadline_at: string | null; brief_id: string; is_sample: boolean }>(
      "SELECT id, test_id, status, deadline_at, brief_id, is_sample FROM test_matches WHERE id = $1 AND tester_id = $2 FOR UPDATE", [matchId, testerId])).rows[0];
    if (!m) throw new HttpError(404, "Invitation not found");
    if (m.status === "accepted") return { testId: m.test_id };
    if (m.status !== "invited") throw new HttpError(409, "This invitation is no longer open");
    if (m.deadline_at && new Date(m.deadline_at) < new Date()) throw new HttpError(409, "This invitation has expired");
    const consents = (await c.query<{ n: number }>("SELECT count(*)::int AS n FROM tester_consents WHERE user_id = $1", [testerId])).rows[0].n;
    if (consents < 4) throw new HttpError(409, "Finish your onboarding consents first");
    const country = (await c.query<{ country: string }>("SELECT country FROM tester_profiles WHERE user_id = $1", [testerId])).rows[0]?.country ?? "";
    const consent = { recording: true, rewards: true, time: true, at: new Date().toISOString(), via: "invite" };
    const s = (await c.query<{ id: string }>(
      `INSERT INTO sessions (test_id, tester_id, status, consent, join_option, country, is_sample) VALUES ($1,$2,'joined',$3,'web',$4,$5)
       ON CONFLICT (test_id, tester_id) DO UPDATE SET status = sessions.status RETURNING id`,
      [m.test_id, testerId, JSON.stringify(consent), country, m.is_sample])).rows[0];
    await c.query("UPDATE test_matches SET status = 'accepted', responded_at = now(), session_id = $2 WHERE id = $1", [matchId, s.id]);
    await c.query("UPDATE tester_profiles SET tests_started = tests_started + 1 WHERE user_id = $1", [testerId]);
    return { testId: m.test_id };
  });
}

export async function declineMatch(matchId: string, testerId: string, reason: string) {
  const m = await one<{ brief_id: string }>(
    `UPDATE test_matches SET status = 'declined', responded_at = now(), decline_reason = $3 WHERE id = $1 AND tester_id = $2 AND status = 'invited' RETURNING brief_id`,
    [matchId, testerId, reason.slice(0, 300)],
  );
  if (!m) throw new HttpError(409, "This invitation is no longer open");
  await refill(m.brief_id);
}

// ---- Ratings, quality, design pilot ----
export async function recomputeQuality(testerId: string) {
  const r = await one<{ sample: number | null; avg: number | null; n: number; completed: number; invited: number }>(
    `SELECT (SELECT score FROM tester_sample_tasks WHERE user_id = $1) AS sample,
            (SELECT avg(rating)::float FROM tester_ratings WHERE tester_id = $1) AS avg,
            (SELECT count(*)::int FROM tester_ratings WHERE tester_id = $1) AS n,
            (SELECT count(*)::int FROM test_matches WHERE tester_id = $1 AND status IN ('completed','rated')) AS completed,
            (SELECT count(*)::int FROM test_matches WHERE tester_id = $1 AND status <> 'shortlisted') AS invited`, [testerId]);
  if (!r) return;
  const sample = r.sample !== null ? r.sample / 5 : 0.5;
  const rating = r.avg !== null ? r.avg / 5 : sample;
  const completion = r.invited ? r.completed / r.invited : 0.5;
  const quality = Math.round(100 * (0.4 * sample + 0.4 * rating + 0.2 * completion));
  await q("UPDATE tester_onboarding SET quality = $2, updated_at = now() WHERE user_id = $1", [testerId, quality]);
}

export async function rateMatch(matchId: string, founderId: string, b: { rating: number; tags: string[]; note: string }) {
  const m = await one<{ id: string; tester_id: string; status: string; is_sample: boolean }>(
    `SELECT m.id, m.tester_id, m.status, m.is_sample FROM test_matches m JOIN test_briefs br ON br.id = m.brief_id WHERE m.id = $1 AND br.founder_id = $2`, [matchId, founderId]);
  if (!m) throw new HttpError(404, "Not found");
  if (!["completed", "rated"].includes(m.status)) throw new HttpError(409, "You can rate a tester once they've submitted feedback");
  await q(
    `INSERT INTO tester_ratings (match_id, founder_id, tester_id, rating, tags, note, is_sample) VALUES ($1,$2,$3,$4,$5,$6,$7)
     ON CONFLICT (match_id) DO UPDATE SET rating = EXCLUDED.rating, tags = EXCLUDED.tags, note = EXCLUDED.note`,
    [matchId, founderId, m.tester_id, b.rating, b.tags, b.note, m.is_sample],
  );
  await q("UPDATE test_matches SET status = 'rated' WHERE id = $1", [matchId]);
  await recomputeQuality(m.tester_id);
}

export async function offerPilot(matchId: string, founderId: string) {
  const m = await one<{ rating_id: string | null; tester_id: string; product: string; is_sample: boolean }>(
    `SELECT r.id AS rating_id, m.tester_id, COALESCE(br.spec->'product'->>'name', 'a product') AS product, m.is_sample
     FROM test_matches m JOIN test_briefs br ON br.id = m.brief_id LEFT JOIN tester_ratings r ON r.match_id = m.id WHERE m.id = $1 AND br.founder_id = $2`, [matchId, founderId]);
  if (!m) throw new HttpError(404, "Not found");
  if (!m.rating_id) throw new HttpError(409, "Rate this tester first");
  await q("UPDATE tester_ratings SET pilot_status = 'offered', pilot_offered_at = now() WHERE id = $1 AND pilot_status IN ('none','declined')", [m.rating_id]);
  const t = await one<{ email: string; name: string }>("SELECT email, name FROM users WHERE id = $1", [m.tester_id]);
  const f = await one<{ name: string }>("SELECT name FROM users WHERE id = $1", [founderId]);
  if (t && !m.is_sample) await sendTesterMail(t.email, `${f?.name || "A founder"} would like to talk`, `Hi ${t.name.split(" ")[0] || "there"},\n\n${f?.name || "A founder"} liked your feedback on ${m.product} and would like to invite you to a design pilot: a longer, closer collaboration. Accept or decline here: ${env.appUrl}/t/invites\n\nAlpha`);
}

// ---- Timeouts and nudges (run from the hourly job) ----
export async function runMatchCron() {
  const out = { timedOut: 0, nudged: 0, refilled: 0 };
  const late = await q<{ id: string; brief_id: string; session_id: string | null }>(
    "UPDATE test_matches SET status = 'timed_out', responded_at = now() WHERE status IN ('invited','accepted') AND deadline_at < now() RETURNING id, brief_id, session_id");
  out.timedOut = late.length;
  const sessions = late.map((l) => l.session_id).filter(Boolean);
  if (sessions.length) await q("UPDATE sessions SET status = 'abandoned' WHERE id = ANY($1::uuid[]) AND status IN ('joined','live')", [sessions]);
  for (const brief of new Set(late.map((l) => l.brief_id))) out.refilled += (await refill(brief)).invited;
  const nudge = await q<{ id: string; email: string; name: string; product: string; deadline_at: string; is_sample: boolean }>(
    `UPDATE test_matches m SET nudged_at = now() FROM users u, test_briefs b
     WHERE m.tester_id = u.id AND b.id = m.brief_id AND m.status IN ('invited','accepted') AND m.nudged_at IS NULL AND m.deadline_at < now() + interval '24 hours' AND m.deadline_at > now()
     RETURNING m.id, u.email, u.name, COALESCE(b.spec->'product'->>'name', 'the product') AS product, m.deadline_at, m.is_sample`);
  for (const n of nudge) {
    out.nudged++;
    if (!n.is_sample) await sendTesterMail(n.email, `Reminder: ${n.product} test closes soon`, `Hi ${n.name.split(" ")[0] || "there"},\n\nYour test of ${n.product} closes ${new Date(n.deadline_at).toUTCString()}. Open it here: ${env.appUrl}/t/invites\n\nAlpha`);
  }
  return out;
}
