import { z } from "zod";
import { route, json, body, apiUser, uuidParam, HttpError } from "@/lib/http";
import { one } from "@/lib/db";

type Ctx = { params: Promise<{ id: string }> };
const Body = z.object({ status: z.enum(["live", "paused", "closed"]) });
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "founder");
  const id = uuidParam((await params).id);
  const { status } = await body(req, Body, 200);
  const r = await one("UPDATE tests SET status = $1 WHERE id = $2 AND founder_id = $3 AND status <> 'draft' RETURNING id", [status, id, user.id]);
  if (!r) throw new HttpError(404, "Not found");
  return json({ status });
});
