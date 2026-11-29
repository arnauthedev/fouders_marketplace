import "server-only";
import type { NextRequest } from "next/server";
import { HttpError } from "./http";
import { one } from "./db";
import { raised } from "./credits";
import { getSteps, stepStates } from "./live";
import { sessionTotals } from "./session-core";

/** Read a raw binary body with a hard size limit. */
export async function rawBody(req: NextRequest, maxBytes: number): Promise<Buffer> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > maxBytes) throw new HttpError(413, "Upload too large");
  const buf = Buffer.from(await req.arrayBuffer());
  if (buf.length > maxBytes) throw new HttpError(413, "Upload too large");
  return buf;
}

/** Everything the live page needs to render (polled every few seconds). */
export async function liveState(sessionId: string, testId: string) {
  const [steps, states, totals, s, t] = await Promise.all([
    getSteps(testId),
    stepStates(sessionId),
    sessionTotals(sessionId),
    one<{ status: string; analysis_status: string; recording_bytes: number; transcript_lines: number }>(
      "SELECT status, analysis_status, recording_bytes::int AS recording_bytes, jsonb_array_length(transcript) AS transcript_lines FROM sessions WHERE id = $1",
      [sessionId],
    ),
    one<{ offer_raise_pct: number; feedback_pool: number; first_finder_bonus: number }>("SELECT offer_raise_pct, feedback_pool, first_finder_bonus FROM tests WHERE id = $1", [testId]),
  ]);
  const raise = t?.offer_raise_pct ?? 0;
  const byId = Object.fromEntries(states.map((x) => [x.step_id, x]));
  return {
    status: s?.status ?? "joined",
    analysisStatus: s?.analysis_status ?? "none",
    recordingBytes: s?.recording_bytes ?? 0,
    transcriptLines: s?.transcript_lines ?? 0,
    totals,
    feedbackMax: raised(t?.feedback_pool ?? 0, raise),
    firstFinderBonus: raised(t?.first_finder_bonus ?? 0, raise),
    steps: steps.map((st) => {
      const x = byId[st.id];
      const ev = (x?.evidence ?? {}) as { reason?: string; note?: string; t?: number };
      return {
        id: st.id, ord: st.ord, label: st.label, description: st.description, credits: raised(st.credits, raise),
        verification: st.verification, sdkEvent: st.sdk_event, dayOffset: st.day_offset,
        state: (x?.status ?? "todo") as "todo" | "claimed" | "verified" | "rejected",
        verifiedBy: x?.verified_by ?? null, note: ev.reason ?? ev.note ?? null, t: typeof ev.t === "number" ? ev.t : null,
      };
    }),
  };
}
export type LiveState = Awaited<ReturnType<typeof liveState>>;
