import "server-only";
import { z } from "zod";
import { fence, generateJson } from "../ai/gemini";
import { MODELS } from "../env";
import { str, list, num } from "../ai/lenient";
import { specText } from "./scoring.ts";
import type { Cand, Spec } from "./types.ts";

// Stage 3: Gemini rerank of the top candidates. One line of "why this tester" plus a risk flag; a small bounded score adjustment.
// Timeout, one retry (inside generateJson), and the caller falls back to the numeric ranking and template reasons.
const Out = z.object({ picks: list(z.object({ id: str(60), reason: str(220), risk: str(160), adjust: num(-10, 10, 0) }), 40) });

export async function rerank(spec: Spec, top: { c: Cand; score: number }[]): Promise<Map<string, { reason: string; risk: string; adjust: number }> | null> {
  if (!top.length) return new Map();
  try {
    const compact = top.map(({ c, score }) => ({ id: c.id, role: c.role, company: c.company, seniority: c.seniority, domains: c.domains, tools: c.tools, pain_points: c.pain_points.map((p) => p.slice(0, 200)), score }));
    const out = await generateJson({
      model: MODELS.main,
      system:
        "You rerank beta-tester candidates for a founder. For EVERY candidate return {id, reason, risk, adjust}. reason: one plain sentence on why this person suits this test, naming something concrete from their profile. " +
        "risk: a short flag if there is a real concern (too senior to behave like a typical user, possible competitor link, thin answers, weak domain match), else an empty string. " +
        "adjust: an integer from -10 to 10 to nudge the numeric score where your judgement differs. Use only the data given; never invent facts. Return JSON {\"picks\": [...]}.",
      parts: [`Target: ${specText(spec)}\nExclusions: ${spec.target.exclusions.join(", ") || "none"}`, fence("candidates", compact, 20_000)],
      schema: Out,
      temperature: 0.2,
      timeoutMs: 30_000,
      thinkingBudget: 512,
      maxOutputTokens: 6000,
    });
    const ids = new Set(top.map((t) => t.c.id));
    return new Map(out.picks.filter((p) => ids.has(p.id) && p.reason).map((p) => [p.id, { reason: p.reason, risk: p.risk, adjust: Math.round(p.adjust) }]));
  } catch (e) {
    console.error("[engine] rerank failed, using numeric ranking:", e instanceof Error ? e.message : e);
    return null;
  }
}
