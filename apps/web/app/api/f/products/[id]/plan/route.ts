import { z } from "zod";
import { route, json, body, apiUser, uuidParam, HttpError } from "@/lib/http";
import { one } from "@/lib/db";

// D23: Free (one AI analysis per test) or Continuous improvement (€49/month sample price). No payment collected here.
type Ctx = { params: Promise<{ id: string }> };
const Body = z.object({ subscription: z.enum(["free", "continuous"]), analyze_every: z.number().int().min(1).max(100).default(5) });
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "founder");
  const id = uuidParam((await params).id);
  const b = await body(req, Body, 500);
  const r = await one("UPDATE products SET subscription = $1, analyze_every = $2 WHERE id = $3 AND founder_id = $4 RETURNING id", [b.subscription, b.analyze_every, id, user.id]);
  if (!r) throw new HttpError(404, "Not found");
  return json(b);
});
