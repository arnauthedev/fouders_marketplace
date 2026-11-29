import { z } from "zod";
import { route, json, body, apiUser, uuidParam, HttpError } from "@/lib/http";
import { q, one } from "@/lib/db";
import { settleSession } from "@/lib/session-core";
import { trackEvent } from "@/lib/ch";

// D6: raising the offer applies to everyone, including testers already in progress. Raises only go up.
type Ctx = { params: Promise<{ id: string }> };
const Body = z.object({ pct: z.number().int().min(5).max(100) });
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "founder");
  const id = uuidParam((await params).id);
  const { pct } = await body(req, Body, 500);
  const t = await one<{ offer_raise_pct: number; budget_cap_credits: number; spots: number; max: number }>(
    `SELECT t.offer_raise_pct, t.budget_cap_credits, t.spots,
            (SELECT COALESCE(sum(credits),0) FROM steps WHERE test_id = t.id)::int + t.feedback_pool + t.first_finder_bonus AS max
     FROM tests t WHERE t.id = $1 AND t.founder_id = $2`, [id, user.id]);
  if (!t) throw new HttpError(404, "Not found");
  const next = t.offer_raise_pct + pct;
  if (next > 200) throw new HttpError(400, "That would more than triple the offer");
  const needed = Math.ceil(t.spots * t.max * (1 + next / 100));
  await q("UPDATE tests SET offer_raise_pct = $1, budget_cap_credits = GREATEST(budget_cap_credits, $2) WHERE id = $3", [next, needed, id]);
  // Re-price verified steps of testers already in progress, then settle (paid rows never change).
  await q(
    `UPDATE step_completions sc SET credits = round(st.credits * (1 + $1::numeric / 100))
     FROM steps st, sessions s WHERE st.id = sc.step_id AND s.id = sc.session_id AND s.test_id = $2 AND sc.status = 'verified'`,
    [next, id],
  );
  const sess = await q<{ id: string }>("SELECT id FROM sessions WHERE test_id = $1", [id]);
  for (const s of sess) await settleSession(s.id);
  trackEvent({ test_id: id, source: "app", type: "offer_raised", name: String(next), props: { pct: next } });
  return json({ offer_raise_pct: next, budget_cap_credits: Math.max(t.budget_cap_credits, needed) });
});
