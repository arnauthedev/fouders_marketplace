import { route, apiUser, json } from "@/lib/http";
import { rankTestsForTester } from "@/lib/matching";

/** How many live tests match the tester right now, and what they are worth together. */
export const GET = route(async (req) => {
  const user = await apiUser(req, "tester");
  const ranked = await rankTestsForTester(user.id);
  return json({ count: ranked.length, maxCredits: ranked.reduce((a, t) => a + t.maxCredits, 0), top: ranked.slice(0, 3).map((t) => ({ id: t.id, title: t.title, reasons: t.reasons })) });
});
