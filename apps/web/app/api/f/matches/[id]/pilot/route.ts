import { route, apiUser, json, uuidParam } from "@/lib/http";
import { offerPilot } from "@/lib/engine/lifecycle";

type Ctx = { params: Promise<{ id: string }> };
/** "Offer design pilot": stores the intent and notifies the tester (email if configured, always in their inbox). */
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "founder");
  await offerPilot(uuidParam((await params).id), user.id);
  return json({ ok: true });
});
