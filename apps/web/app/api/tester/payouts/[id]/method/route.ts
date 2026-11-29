import { z } from "zod";
import { route, apiUser, body, json, uuidParam, HttpError } from "@/lib/http";
import { one } from "@/lib/db";

type Ctx = { params: Promise<{ id: string }> };
const Body = z.object({ method: z.enum(["cash", "perk"]) });

/** When the founder lets testers choose (reward_type 'choice'), the tester picks cash or perk per test. */
export const POST = route<Ctx>(async (req, { params }) => {
  const id = uuidParam((await params).id);
  const user = await apiUser(req, "tester");
  const { method } = await body(req, Body, 500);
  const row = await one<{ id: string }>(
    `UPDATE payouts p SET method = $3 FROM tests t
     WHERE p.id = $1 AND p.tester_id = $2 AND p.status = 'owed' AND t.id = p.test_id AND t.reward_type = 'choice'
     RETURNING p.id`,
    [id, user.id, method],
  );
  if (!row) throw new HttpError(409, "This reward's method can't be changed");
  return json({ ok: true });
});
