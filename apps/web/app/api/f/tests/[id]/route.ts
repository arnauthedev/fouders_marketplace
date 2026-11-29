import { route, json, body, apiUser, uuidParam } from "@/lib/http";
import { trackEvent } from "@/lib/ch";
import { rateLimit } from "@/lib/ratelimit";
import { TestInput } from "@/lib/test-input";
import { saveTest } from "@/lib/test-save";

// Save changes to a test (draft or live). publish: true on a draft makes it live.
type Ctx = { params: Promise<{ id: string }> };
export const PATCH = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "founder");
  const id = uuidParam((await params).id);
  const b = await body(req, TestInput, 40_000);
  await rateLimit(`publish:${user.id}`, 120, 3600);
  const r = await saveTest(user.id, b, id);
  if (r.problems) return json({ error: "Honesty check failed", problems: r.problems }, 422);
  trackEvent({ test_id: id, source: "app", type: "test_saved", name: r.status, props: { steps: b.steps.length, spots: b.spots } });
  return json({ id: r.id, status: r.status, warnings: r.warnings });
});
