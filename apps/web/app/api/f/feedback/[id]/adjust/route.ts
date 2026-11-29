import { z } from "zod";
import { route, json, body, apiUser, uuidParam, HttpError } from "@/lib/http";
import { one, q } from "@/lib/db";
import { feedbackCredits } from "@/lib/credits";
import { settleSession } from "@/lib/session-core";

// Founder adjusts an insight score within ±2 points, with a reason the tester sees (D11).
type Ctx = { params: Promise<{ id: string }> };
const Body = z.object({ adjustment: z.number().min(-2).max(2).multipleOf(0.5), reason: z.string().trim().max(400).default("") });
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "founder");
  const id = uuidParam((await params).id);
  const b = await body(req, Body, 2000);
  if (b.adjustment !== 0 && b.reason.length < 5) throw new HttpError(400, "Give a reason; the tester will see it");
  const f = await one<{ score: string; session_id: string; feedback_pool: number; status: string | null }>(
    `SELECT f.score::text, f.session_id, t.feedback_pool, pa.status FROM feedback f JOIN sessions s ON s.id = f.session_id JOIN tests t ON t.id = s.test_id
     LEFT JOIN payouts pa ON pa.test_id = t.id AND pa.tester_id = s.tester_id
     WHERE f.id = $1 AND t.founder_id = $2`,
    [id, user.id],
  );
  if (!f) throw new HttpError(404, "Not found");
  if (f.status === "paid") throw new HttpError(409, "Already marked paid; the score can't change now");
  const final = Math.max(0, Math.min(10, Number(f.score) + b.adjustment));
  const credits = feedbackCredits(final, f.feedback_pool);
  await q("UPDATE feedback SET founder_adjustment = $1, adjustment_reason = $2, credits = $3 WHERE id = $4", [b.adjustment, b.reason, credits, id]);
  const totals = await settleSession(f.session_id);
  return json({ score: final, credits, totals });
});
