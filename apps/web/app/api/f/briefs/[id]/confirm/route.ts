import { after } from "next/server";
import { route, apiUser, json, uuidParam } from "@/lib/http";
import { q } from "@/lib/db";
import { missingEssentials } from "@/lib/engine/spec";
import { budgetPlan } from "@/lib/engine/budget";
import { runMatchingSafe } from "@/lib/engine/run";
import { ownBrief } from "@/lib/engine/queries";

type Ctx = { params: Promise<{ id: string }> };

/** Confirms the spec and starts matching in the background. Refuses to run on missing essentials or an uncovered budget. */
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "founder");
  const b = await ownBrief(uuidParam((await params).id), user.id);
  if (b.status === "launched" || b.status === "closed") return json({ error: "This test is already launched" }, 409);
  const missing = missingEssentials(b.spec);
  if (missing.length) return json({ error: "Fill in the highlighted fields first", missing }, 422);
  const plan = budgetPlan({ budget_eur: b.spec.budget.total_eur, reward_eur: b.spec.reward_eur, est_minutes: b.spec.est_minutes, desired_count: b.spec.tester_count });
  if (!plan.covers) return json({ error: "Your budget doesn't cover this many testers", plan }, 422);
  // Freeze the numbers the engine and the invites will use.
  const spec = { ...b.spec, tester_count: plan.target, reward_eur: plan.reward_eur, est_minutes: plan.est_minutes };
  await q("UPDATE test_briefs SET spec = $2, status = 'matching', match_error = '', updated_at = now() WHERE id = $1", [b.id, JSON.stringify(spec)]);
  after(() => runMatchingSafe(b.id));
  return json({ status: "matching", plan });
});
