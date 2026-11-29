import { route, json, apiUser, uuidParam, HttpError } from "@/lib/http";
import { one } from "@/lib/db";
import { env } from "@/lib/env";
import { detectMilestones, detectExperiments } from "@/lib/sdk-detect";

// Live "Connect your SDK" state: the key, and every stage / A/B test the product has sent so far (polled by the editor).
type Ctx = { params: Promise<{ id: string }> };
export const GET = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "founder");
  const id = uuidParam((await params).id);
  const p = await one<{ id: string; name: string; sdk_key: string }>("SELECT id, name, sdk_key FROM products WHERE id = $1 AND founder_id = $2", [id, user.id]);
  if (!p) throw new HttpError(404, "Not found");
  const [milestones, experiments] = await Promise.all([
    detectMilestones(p.id).catch((e) => { console.warn("[sdk-detect]", e instanceof Error ? e.message.slice(0, 160) : e); return null; }),
    detectExperiments(p.id),
  ]);
  return json({ product: { id: p.id, name: p.name }, sdk_key: p.sdk_key, host: env.appUrl, milestones, experiments });
});
