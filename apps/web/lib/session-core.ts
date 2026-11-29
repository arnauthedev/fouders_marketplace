import "server-only";
import { one, q } from "./db";
import { trackEvent } from "./ch";
import { testerHash } from "./crypto";
import { raised } from "./credits";

// Shared contract between the tester session, SDK ingest and founder review.
// Credits lock in when a step is verified (SPEC §4.3). Payout rows are what founders owe (D3).

type StepRow = { id: string; test_id: string; label: string; credits: number; sdk_event: string | null; ord: number };

/** Verify one step of a session, by step id or by the SDK event name. Idempotent. */
export async function markStepVerified(opts: {
  sessionId: string;
  stepId?: string;
  sdkEvent?: string;
  by: "gemini_video" | "sdk" | "screenshot" | "founder";
  evidence?: Record<string, unknown>;
}): Promise<{ stepId: string; credits: number; already: boolean } | null> {
  const s = await one<{ id: string; test_id: string; tester_id: string; status: string; is_sample: boolean; offer_raise_pct: number }>(
    `SELECT s.id, s.test_id, s.tester_id, s.status, s.is_sample, t.offer_raise_pct
     FROM sessions s JOIN tests t ON t.id = s.test_id WHERE s.id = $1`,
    [opts.sessionId],
  );
  if (!s || s.status === "abandoned") return null;
  const step = opts.stepId
    ? await one<StepRow>("SELECT id, test_id, label, credits, sdk_event, ord FROM steps WHERE id = $1 AND test_id = $2", [opts.stepId, s.test_id])
    : await one<StepRow>("SELECT id, test_id, label, credits, sdk_event, ord FROM steps WHERE sdk_event = $1 AND test_id = $2", [opts.sdkEvent, s.test_id]);
  if (!step) return null;
  const credits = raised(step.credits, s.offer_raise_pct);
  const prev = await one<{ status: string }>("SELECT status FROM step_completions WHERE session_id = $1 AND step_id = $2", [s.id, step.id]);
  if (prev?.status === "verified") return { stepId: step.id, credits, already: true };
  await q(
    `INSERT INTO step_completions (session_id, step_id, status, verified_by, evidence, credits, verified_at)
     VALUES ($1, $2, 'verified', $3, $4, $5, now())
     ON CONFLICT (session_id, step_id) DO UPDATE SET status = 'verified', verified_by = EXCLUDED.verified_by,
       evidence = step_completions.evidence || EXCLUDED.evidence, credits = EXCLUDED.credits, verified_at = now()`,
    [s.id, step.id, opts.by, JSON.stringify(opts.evidence ?? {}), credits],
  );
  trackEvent({
    test_id: s.test_id, session_id: s.id, tester_id_hash: testerHash(s.tester_id),
    source: opts.by === "sdk" ? "sdk" : "session", type: "step", name: step.sdk_event ?? `step_${step.ord}`,
    props: { ord: step.ord, label: step.label, verified_by: opts.by }, is_sample: s.is_sample,
  });
  await settleSession(s.id);
  return { stepId: step.id, credits, already: false };
}

/** A tester claims a step in a link-only test; Gemini (or the founder) verifies it later. */
export async function claimStep(sessionId: string, stepId: string, t?: number) {
  await q(
    `INSERT INTO step_completions (session_id, step_id, status, evidence) VALUES ($1, $2, 'claimed', $3)
     ON CONFLICT (session_id, step_id) DO NOTHING`,
    [sessionId, stepId, JSON.stringify(t !== undefined ? { claimed_t: t } : {})],
  );
}

export type SessionTotals = { steps: number; feedback: number; firstFinder: number; total: number; pending: number };

export async function sessionTotals(sessionId: string): Promise<SessionTotals> {
  const r = await one<{ steps: number; pending: number; feedback: number; ff: number }>(
    `SELECT
       COALESCE((SELECT sum(credits) FROM step_completions WHERE session_id = $1 AND status = 'verified'), 0)::int AS steps,
       COALESCE((SELECT sum(st.credits) FROM step_completions sc JOIN steps st ON st.id = sc.step_id
                 WHERE sc.session_id = $1 AND sc.status = 'claimed'), 0)::int AS pending,
       COALESCE((SELECT credits FROM feedback WHERE session_id = $1), 0)::int AS feedback,
       COALESCE((SELECT first_finder_credits FROM feedback WHERE session_id = $1), 0)::int AS ff`,
    [sessionId],
  );
  const steps = r?.steps ?? 0, feedback = r?.feedback ?? 0, ff = r?.ff ?? 0;
  return { steps, feedback, firstFinder: ff, total: steps + feedback + ff, pending: r?.pending ?? 0 };
}

/** Recompute what the founder owes this tester for this test. Never touches rows already marked paid. */
export async function settleSession(sessionId: string): Promise<SessionTotals> {
  const totals = await sessionTotals(sessionId);
  const s = await one<{ test_id: string; tester_id: string; reward_type: string; is_sample: boolean; pref: { cash?: string; perk?: string } | null }>(
    `SELECT s.test_id, s.tester_id, t.reward_type, s.is_sample, tp.payout_pref AS pref
     FROM sessions s JOIN tests t ON t.id = s.test_id LEFT JOIN tester_profiles tp ON tp.user_id = s.tester_id WHERE s.id = $1`,
    [sessionId],
  );
  if (!s) return totals;
  const method = s.reward_type === "perk" ? "perk" : s.reward_type === "choice" && s.pref?.perk === "preferred" ? "perk" : "cash";
  await q(
    `INSERT INTO payouts (test_id, tester_id, credits, method, is_sample) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (test_id, tester_id) DO UPDATE SET credits = EXCLUDED.credits
     WHERE payouts.status = 'owed'`,
    [s.test_id, s.tester_id, totals.total, method, s.is_sample],
  );
  return totals;
}
