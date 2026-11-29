import { z } from "zod";
import { route, apiUser, uuidParam, json, body, HttpError } from "@/lib/http";
import { q } from "@/lib/db";
import { ownSession } from "@/lib/live";
import { trackEvent } from "@/lib/ch";
import { testerHash } from "@/lib/crypto";

type Ctx = { params: Promise<{ id: string }> };
const Body = z.object({
  mode: z.enum(["screen", "voice"]),
  consent: z.object({ recording: z.literal(true), rewards: z.literal(true), time: z.literal(true) }).optional(),
});

/** Start (or resume) the live session. Recording needs explicit consent first (AGENTS rule 11). */
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "tester");
  const s = await ownSession(uuidParam((await params).id), user.id);
  const b = await body(req, Body, 2000);
  if (s.status === "done" || s.status === "abandoned") throw new HttpError(409, "This test is already finished");
  const hasConsent = s.consent?.recording === true || !!b.consent;
  if (!hasConsent) throw new HttpError(400, "Please agree to the recording first");
  const consent = b.consent ? { ...b.consent, at: new Date().toISOString() } : s.consent;
  const rows = await q<{ live_at: string; recording_parts: unknown[] }>(
    `UPDATE sessions SET status = CASE WHEN status = 'joined' THEN 'live' ELSE status END, live_at = COALESCE(live_at, now()),
       consent = $2, recording_mode = $3
     WHERE id = $1 RETURNING live_at, recording_parts`,
    [s.id, JSON.stringify(consent), b.mode],
  );
  if (s.status === "joined") {
    trackEvent({ test_id: s.test_id, session_id: s.id, tester_id_hash: testerHash(user.id), source: "session", type: "session", name: "session_live", props: { mode: b.mode }, is_sample: s.is_sample });
  }
  return json({ liveAt: rows[0].live_at, part: rows[0].recording_parts.length + 1 });
});
