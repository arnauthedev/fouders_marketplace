import { route, json, body, apiUser } from "@/lib/http";
import { trackEvent } from "@/lib/ch";
import { rateLimit } from "@/lib/ratelimit";
import { TestInput } from "@/lib/test-input";
import { saveTest } from "@/lib/test-save";

// Create a test: publish now, or save as a draft (publish: false).
export const POST = route(async (req) => {
  const user = await apiUser(req, "founder");
  const b = await body(req, TestInput, 40_000);
  await rateLimit(`publish:${user.id}`, 40, 3600);
  const r = await saveTest(user.id, b);
  if (r.problems) return json({ error: "Honesty check failed", problems: r.problems }, 422);
  if (r.status === "live") trackEvent({ test_id: r.id, source: "app", type: "test_published", name: b.category, props: { spots: b.spots, reward_type: b.reward_type, steps: b.steps.length } });
  return json({ id: r.id, status: r.status, warnings: r.warnings });
});
