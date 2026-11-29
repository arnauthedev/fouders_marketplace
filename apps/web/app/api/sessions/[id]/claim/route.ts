import { z } from "zod";
import { route, apiUser, uuidParam, json, body, HttpError } from "@/lib/http";
import { one } from "@/lib/db";
import { ownSession } from "@/lib/live";
import { liveState } from "@/lib/live-api";
import { claimStep } from "@/lib/session-core";

type Ctx = { params: Promise<{ id: string }> };
const Body = z.object({ stepId: z.string().uuid(), t: z.number().min(0).max(86_400).optional() });

/** "I did this": the step waits for Gemini to confirm it from the recording (or for the SDK event). */
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "tester");
  const s = await ownSession(uuidParam((await params).id), user.id);
  if (s.status !== "live") throw new HttpError(409, "The test is not live");
  const b = await body(req, Body, 1000);
  const step = await one("SELECT id FROM steps WHERE id = $1 AND test_id = $2", [b.stepId, s.test_id]);
  if (!step) throw new HttpError(404, "Step not found");
  await claimStep(s.id, b.stepId, b.t);
  return json(await liveState(s.id, s.test_id));
});
