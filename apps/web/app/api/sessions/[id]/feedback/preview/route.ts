import { z } from "zod";
import { route, apiUser, uuidParam, json, body, HttpError } from "@/lib/http";
import { ownSession, getTest } from "@/lib/live";
import { rateLimit } from "@/lib/ratelimit";
import { feedbackCredits, raised } from "@/lib/credits";
import { previewScore } from "@/lib/ai/scoring";
import { testIssues } from "@/lib/issues";

type Ctx = { params: Promise<{ id: string }> };
const Turns = z.array(z.object({ role: z.enum(["ai", "tester"]), text: z.string().max(2000) })).max(24);
const Body = z.object({ text: z.string().max(6000).default(""), turns: Turns.default([]) });

/** Live insight score while the tester talks or types (fast model, rate-limited). */
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "tester");
  const s = await ownSession(uuidParam((await params).id), user.id);
  if (s.status !== "live" && s.status !== "feedback") throw new HttpError(409, "Feedback is closed for this test");
  await rateLimit(`preview:${s.id}`, 60, 600);
  const b = await body(req, Body, 40_000);
  const test = await getTest(s.test_id);
  if (!test) throw new HttpError(404, "Test not found");
  const words = (b.text + " " + b.turns.filter((t) => t.role === "tester").map((t) => t.text).join(" ")).trim().split(/\s+/).filter(Boolean).length;
  if (words < 3) {
    return json({ rubric: { specific: 0, reproducible: 0, new: 0, actionable: 0 }, score: 0, tips: ["Say which screen it happened on", "Say how to make it happen again", "Suggest what to change"], likely_new: false, credits: 0, firstFinderBonus: raised(test.first_finder_bonus, test.offer_raise_pct) });
  }
  const r = await previewScore({ productName: test.product_name, text: b.text, turns: b.turns, issues: await testIssues(s.test_id) }).catch(() => {
    throw new HttpError(503, "Live score is busy, it will update in a moment");
  });
  return json({ ...r, credits: feedbackCredits(r.score, raised(test.feedback_pool, test.offer_raise_pct)), firstFinderBonus: raised(test.first_finder_bonus, test.offer_raise_pct) });
});
