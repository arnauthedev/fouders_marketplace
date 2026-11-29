import { route, apiUser, uuidParam, json, HttpError } from "@/lib/http";
import { q } from "@/lib/db";
import { ownSession } from "@/lib/live";
import { trackEvent } from "@/lib/ch";
import { testerHash } from "@/lib/crypto";
import { analyzeSession } from "@/lib/ai/session-analysis";

type Ctx = { params: Promise<{ id: string }> };

/** Stop the live part: recording ends, Gemini analysis runs in the background, the tester goes to feedback. */
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "tester");
  const s = await ownSession(uuidParam((await params).id), user.id);
  if (s.status === "feedback") return json({ ok: true });
  if (s.status !== "live") throw new HttpError(409, "The test is not live");
  await q("UPDATE sessions SET status = 'feedback', analysis_status = 'pending' WHERE id = $1 AND status = 'live'", [s.id]);
  trackEvent({ test_id: s.test_id, session_id: s.id, tester_id_hash: testerHash(user.id), source: "session", type: "session", name: "session_finished", props: { bytes: s.recording_bytes }, is_sample: s.is_sample });
  void analyzeSession(s.id);
  return json({ ok: true });
});
