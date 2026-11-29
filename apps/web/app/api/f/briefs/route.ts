import { z } from "zod";
import { route, apiUser, body, json } from "@/lib/http";
import { one } from "@/lib/db";
import { rateLimit } from "@/lib/ratelimit";
import { extractBrief } from "@/lib/ai/brief";
import { missingEssentials, followupFor } from "@/lib/engine/spec";

const Body = z.object({ text: z.string().trim().min(15, "Tell us a bit more (a couple of sentences)").max(6000), timezone: z.string().trim().max(60).default("UTC") });

/** Voice (already transcribed) or typed brief -> structured spec, plus at most one follow-up question. */
export const POST = route(async (req) => {
  const user = await apiUser(req, "founder");
  await rateLimit(`brief:${user.id}`, 20, 3600);
  const { text, timezone } = await body(req, Body, 10_000);
  const { spec, ok } = await extractBrief(text, timezone);
  const missing = missingEssentials(spec);
  const followup = ok && missing.length ? followupFor(missing) : "";
  const sample = !!(await one<{ is_sample: boolean }>("SELECT is_sample FROM users WHERE id = $1", [user.id]))?.is_sample; // demo founders only ever see demo testers
  const row = await one<{ id: string }>(
    "INSERT INTO test_briefs (founder_id, transcript, followup, spec, is_sample) VALUES ($1,$2,$3,$4,$5) RETURNING id",
    [user.id, text, followup, JSON.stringify(spec), sample],
  );
  return json({ id: row!.id, spec, followup, missing, aiOk: ok });
});
