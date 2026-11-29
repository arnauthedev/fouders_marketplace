import { z } from "zod";
import { route, apiUser, json, body, uuidParam, HttpError } from "@/lib/http";
import { one } from "@/lib/db";

// Founder: set an experiment's goal (a step id or custom event name) or stop it.
const Body = z.object({
  goal_step: z.string().trim().regex(/^[A-Za-z0-9_.-]{1,60}$/).nullable().optional(),
  status: z.enum(["running", "stopped"]).optional(),
});

export const PATCH = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await apiUser(req, "founder");
  const id = uuidParam((await params).id);
  const data = await body(req, Body, 2000);
  const row = await one<{ id: string; goal_step: string | null; status: string }>(
    `UPDATE experiments e SET
       goal_step = CASE WHEN $3::boolean THEN $4::text ELSE e.goal_step END,
       status = COALESCE($5::text, e.status)
     FROM products p
     WHERE e.id = $1 AND p.id = e.product_id AND p.founder_id = $2
     RETURNING e.id, e.goal_step, e.status`,
    [id, user.id, data.goal_step !== undefined, data.goal_step ?? null, data.status ?? null],
  );
  if (!row) throw new HttpError(404, "Not found");
  return json({ experiment: row });
});
