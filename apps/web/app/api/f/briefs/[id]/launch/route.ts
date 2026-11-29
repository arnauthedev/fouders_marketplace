import { route, apiUser, json, uuidParam } from "@/lib/http";
import { rateLimit } from "@/lib/ratelimit";
import { launchBrief } from "@/lib/engine/lifecycle";

type Ctx = { params: Promise<{ id: string }> };

/** Creates the invite-only test from the confirmed spec and invites the ticked testers. No money moves; rewards are recorded as credits (D3). */
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "founder");
  await rateLimit(`launch:${user.id}`, 10, 3600);
  return json(await launchBrief(uuidParam((await params).id), user.id));
});
