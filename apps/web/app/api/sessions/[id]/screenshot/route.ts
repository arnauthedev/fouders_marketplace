import { route, apiUser, uuidParam, json, HttpError } from "@/lib/http";
import { one, q } from "@/lib/db";
import { ownSession, getTest } from "@/lib/live";
import { liveState, rawBody } from "@/lib/live-api";
import { storage } from "@/lib/storage";
import { rateLimit } from "@/lib/ratelimit";
import { markStepVerified, claimStep } from "@/lib/session-core";
import { checkScreenshot } from "@/lib/ai/session-analysis";

type Ctx = { params: Promise<{ id: string }> };
const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

/** D7 fallback (phones without screen sharing): one screenshot per step, checked by Gemini. */
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "tester");
  const s = await ownSession(uuidParam((await params).id), user.id);
  if (s.status !== "live") throw new HttpError(409, "The test is not live");
  await rateLimit(`shot:${s.id}`, 12, 600);
  const ct = (req.headers.get("content-type") ?? "").split(";")[0].trim();
  const ext = TYPES[ct];
  if (!ext) throw new HttpError(415, "Upload a PNG, JPEG or WebP image");
  const stepId = req.nextUrl.searchParams.get("step") ?? "";
  const step = await one<{ id: string; ord: number; label: string; description: string }>(
    "SELECT id, ord, label, description FROM steps WHERE id = $1 AND test_id = $2",
    [uuidParam(stepId), s.test_id],
  );
  if (!step) throw new HttpError(404, "Step not found");
  const image = await rawBody(req, 6 * 1024 * 1024);
  const key = `sessions/${s.id}/step-${step.ord}.${ext}`;
  await storage().put(key, image);
  const test = await getTest(s.test_id);
  const r = await checkScreenshot({ image, mime: ct, stepLabel: step.label, stepHow: step.description, productName: test?.product_name ?? "" });
  if (r.done && r.confidence >= 0.6) {
    await markStepVerified({ sessionId: s.id, stepId: step.id, by: "screenshot", evidence: { screenshot_key: key, confidence: r.confidence, note: r.note } });
  } else {
    await claimStep(s.id, step.id);
    await q(`UPDATE step_completions SET evidence = evidence || $3 WHERE session_id = $1 AND step_id = $2`, [s.id, step.id, JSON.stringify({ screenshot_key: key, reason: r.note || "The screenshot does not show this step yet" })]);
  }
  return json({ ok: r.done && r.confidence >= 0.6, note: r.note, state: await liveState(s.id, s.test_id) });
});
