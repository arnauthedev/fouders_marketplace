import "server-only";
import { z } from "zod";
import { one, q } from "../db";
import { MODELS } from "../env";
import { storage } from "../storage";
import { markStepVerified, settleSession } from "../session-core";
import { getSteps, getTest, stepStates, type SessionAnalysis } from "../live";
import { str, list, num, bool } from "./lenient";
import { deleteFile, fence, filePart, generateJson, uploadFile, type GeminiFile } from "./gemini";

// D7/D21: Gemini video understanding verifies each step from the tester's screen + voice recording
// and marks struggle moments the founder can jump to. Results are stored in Postgres (D19).

const Result = z.object({
  summary: str(2000),
  steps: list(
    z.object({
      ord: num(0, 1000, -1).transform(Math.round),
      seen: bool(false),
      t: z.preprocess((v) => (v === null || v === undefined || v === "" || Number.isNaN(Number(v)) ? null : Math.max(0, Number(v))), z.number().nullable()),
      confidence: num(0, 1, 0.5),
      note: str(400),
    }),
    50,
  ),
  struggles: list(z.object({ t: num(0, 86_400, 0), label: str(200), severity: num(1, 3, 2).transform(Math.round), quote: str(300).optional() }), 12),
});

const SYSTEM = `You review a usability test session for a product-testing marketplace.
A tester was paid to do specific steps in a product while sharing their screen and thinking aloud.
Your job: (1) decide for each step whether the recording shows the tester really completing it, with the second in the recording where it happens;
(2) list the moments where the tester struggled (confusion, waiting, errors, backtracking, hesitation, complaints), with the second and a short neutral label;
(3) write a 2-3 sentence factual summary of what happened.
Be strict and honest: mark a step seen only with visible evidence (or, for audio-only sessions, a clear spoken description). Never guess.
Return JSON: {"summary": string, "steps": [{"ord": number, "seen": boolean, "t": number|null, "confidence": 0..1, "note": string}], "struggles": [{"t": number, "label": string, "severity": 1|2|3, "quote"?: string}]}.`;

const running = new Set<string>();

/** Runs in the background after the tester finishes. Safe to call twice (second call is ignored while running). */
export async function analyzeSession(sessionId: string): Promise<void> {
  if (running.has(sessionId)) return;
  running.add(sessionId);
  const uploaded: GeminiFile[] = [];
  try {
    await q("UPDATE sessions SET analysis_status = 'running', analysis_error = '' WHERE id = $1", [sessionId]);
    const s = await one<{
      test_id: string; recording_parts: { key: string; bytes: number; mime: string }[]; recording_deleted: boolean;
      recording_mode: string; transcript: { t: number; text: string }[];
    }>("SELECT test_id, recording_parts, recording_deleted, recording_mode, transcript FROM sessions WHERE id = $1", [sessionId]);
    if (!s) return;
    const test = await getTest(s.test_id);
    const steps = await getSteps(s.test_id);
    const states = await stepStates(sessionId);
    if (!test) return;

    const parts: (string | ReturnType<typeof filePart>)[] = [];
    const videoParts = s.recording_deleted ? [] : s.recording_parts.filter((p) => p.bytes > 2000 && p.mime.startsWith("video/"));
    for (const p of videoParts.slice(0, 4)) {
      const bytes = await storage().read(p.key);
      const f = await uploadFile(bytes, "video/webm", `alpha-session-${sessionId.slice(0, 8)}`);
      uploaded.push(f);
      parts.push(filePart(f));
    }
    const source: SessionAnalysis["source"] = uploaded.length ? "video" : "transcript";
    const claims = Object.fromEntries(states.map((x) => [x.step_id, x]));
    const stepList = steps.map((st) => ({
      ord: st.ord, label: st.label, how_to_verify: st.description, verification: st.verification,
      tester_pressed_done_at_second: (claims[st.id]?.evidence as { claimed_t?: number })?.claimed_t ?? null,
      already_verified_by_sdk: claims[st.id]?.status === "verified" && claims[st.id]?.verified_by === "sdk",
    }));
    parts.push(
      `Product: ${test.product_name}. Test: ${test.title}.`,
      fence("product_summary", test.summary, 2000),
      `Steps to check (JSON):\n${JSON.stringify(stepList)}`,
      source === "video"
        ? `The attached video${uploaded.length > 1 ? "s are consecutive parts" : " is"} the screen + microphone recording. Timestamps are seconds from the start of the first part.`
        : "There is no screen video (voice-only session or recording unavailable). Judge only from the think-aloud transcript; be conservative.",
      fence("think_aloud_transcript", (s.transcript ?? []).map((l) => `[${Math.round(l.t)}s] ${l.text}`).join("\n") || "(empty)", 15_000),
    );

    const r = await generateJson({ model: MODELS.main, system: SYSTEM, parts, schema: Result, temperature: 0.2, maxOutputTokens: 4096, timeoutMs: 180_000 });
    const analysis: SessionAnalysis = { ...r, analyzed_at: new Date().toISOString(), source };

    for (const st of steps) {
      const v = r.steps.find((x) => x.ord === st.ord);
      const state = claims[st.id];
      if (state?.status === "verified") continue;
      if (v?.seen && v.confidence >= 0.6) {
        await markStepVerified({ sessionId, stepId: st.id, by: "gemini_video", evidence: { t: v.t, confidence: v.confidence, note: v.note, source } });
      } else if (state?.status === "claimed") {
        await q(
          `UPDATE step_completions SET status = 'rejected', evidence = evidence || $3 WHERE session_id = $1 AND step_id = $2 AND status = 'claimed'`,
          [sessionId, st.id, JSON.stringify({ reason: v?.note || "Not visible in the recording", confidence: v?.confidence ?? 0, source })],
        );
      }
    }
    await q("UPDATE sessions SET analysis = $2, analysis_status = 'done' WHERE id = $1", [sessionId, JSON.stringify(analysis)]);
    await settleSession(sessionId);
    if (analysis.struggles?.length) {
      const { mergeStruggles } = await import("../issues");
      await mergeStruggles(sessionId, analysis.struggles).catch((e) => console.error("[analysis] merge struggles:", e instanceof Error ? e.message : e));
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message.slice(0, 300) : "analysis failed";
    console.error("[analysis]", sessionId, msg);
    await q("UPDATE sessions SET analysis_status = 'failed', analysis_error = $2 WHERE id = $1", [sessionId, msg]).catch(() => {});
  } finally {
    for (const f of uploaded) await deleteFile(f.name);
    running.delete(sessionId);
  }
}

// D7 fallback: one screenshot per step, checked by Gemini image understanding.
const Shot = z.object({ done: bool(false), confidence: num(0, 1, 0), note: str(300) });

export async function checkScreenshot(opts: { image: Buffer; mime: string; stepLabel: string; stepHow: string; productName: string }) {
  return generateJson({
    model: MODELS.main,
    system:
      "You verify proof screenshots for a paid product test. Decide whether the screenshot shows the step completed in the named product. " +
      "Be strict: a generic or unrelated screen is not proof. Return JSON {\"done\": boolean, \"confidence\": 0..1, \"note\": string}.",
    parts: [
      `Product: ${opts.productName}`,
      fence("step", `${opts.stepLabel}\nHow to verify: ${opts.stepHow}`, 1000),
      { inline_data: { mime_type: opts.mime, data: opts.image.toString("base64") } },
    ],
    schema: Shot,
    temperature: 0.1,
    timeoutMs: 60_000,
  });
}
