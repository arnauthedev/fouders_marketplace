import "server-only";
import { fence, generateJson } from "./gemini";
import { MODELS } from "../env";
import { z } from "zod";
import { coerceSpec, emptySpec } from "../engine/spec";
import type { Spec } from "../engine/types";

const SYSTEM =
  "A startup founder describes a product they want beta-tested. Extract a structured brief as JSON with exactly these keys: " +
  "product {name, url (only if stated), what (one or two sentences), stage (idea|prototype|beta|launched or as stated), platform (web|ios|android|desktop)}, " +
  "target {role (job or kind of person), domain (industry or field), behaviours (specific things these people do regularly that matter, e.g. 'sends international invoices'), exclusions (ONLY bare names of companies or roles whose people must NOT test it, e.g. [\"Wise\", \"Revolut\"]; never sentences)}, " +
  "goal (what the founder wants to learn), budget {total_eur (number or null), timeline_days (number or null)}, formats (any of interview, usability, sdk; [] if not stated), " +
  "tester_count (number or null), reward_eur (per tester, number or null), est_minutes (how long the test takes, number or null). " +
  "Use null or empty values for anything NOT stated. Never invent a budget, a number of testers or a target persona. Convert other currencies to euros only if the founder gave a rate; otherwise treat a bare '$' or '€' figure as euros.";

/** Brief extraction from the founder's words. Never throws: on failure the founder gets an empty, editable spec with their text in the description. */
export async function extractBrief(transcript: string, tz: string): Promise<{ spec: Spec; ok: boolean }> {
  try {
    const raw = await generateJson({
      model: MODELS.main,
      system: SYSTEM,
      parts: [fence("founder-brief", transcript, 6000)],
      schema: z.any(),
      temperature: 0,
      timeoutMs: 40_000,
      thinkingBudget: 256,
      maxOutputTokens: 3000,
    });
    return { spec: coerceSpec(raw, tz), ok: true };
  } catch (e) {
    console.error("[brief] extraction failed:", e instanceof Error ? e.message : e);
    const s = emptySpec(tz);
    s.product.what = transcript.trim().slice(0, 600);
    return { spec: s, ok: false };
  }
}
