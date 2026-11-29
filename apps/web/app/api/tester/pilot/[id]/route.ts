import { z } from "zod";
import { route, apiUser, body, json, uuidParam, HttpError } from "@/lib/http";
import { one } from "@/lib/db";

type Ctx = { params: Promise<{ id: string }> };
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "tester");
  const { accept } = await body(req, z.object({ accept: z.boolean() }), 500);
  const r = await one("UPDATE tester_ratings SET pilot_status = $3 WHERE id = $1 AND tester_id = $2 AND pilot_status = 'offered' RETURNING id", [uuidParam((await params).id), user.id, accept ? "accepted" : "declined"]);
  if (!r) throw new HttpError(409, "This offer is no longer open");
  return json({ ok: true });
});
