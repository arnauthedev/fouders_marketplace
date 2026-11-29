import { z } from "zod";
import { route, apiUser, body, json } from "@/lib/http";
import { q } from "@/lib/db";

/** Pause toggle: paused testers are skipped by the matching engine. */
export const POST = route(async (req) => {
  const user = await apiUser(req, "tester");
  const { paused } = await body(req, z.object({ paused: z.boolean() }), 500);
  await q("UPDATE tester_onboarding SET paused = $2, updated_at = now() WHERE user_id = $1 AND status = 'active'", [user.id, paused]);
  return json({ paused });
});
