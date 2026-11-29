import { z } from "zod";
import { route, apiUser, body, json, uuidParam } from "@/lib/http";
import { declineMatch } from "@/lib/engine/lifecycle";

type Ctx = { params: Promise<{ id: string }> };
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "tester");
  const { reason } = await body(req, z.object({ reason: z.string().trim().max(300).default("") }), 2000);
  await declineMatch(uuidParam((await params).id), user.id, reason);
  return json({ ok: true });
});
