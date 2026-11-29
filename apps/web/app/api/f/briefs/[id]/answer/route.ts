import { z } from "zod";
import { route, apiUser, body, json, uuidParam, HttpError } from "@/lib/http";
import { q } from "@/lib/db";
import { rateLimit } from "@/lib/ratelimit";
import { extractBrief } from "@/lib/ai/brief";
import { missingEssentials } from "@/lib/engine/spec";
import { ownBrief } from "@/lib/engine/queries";

type Ctx = { params: Promise<{ id: string }> };

/** The single follow-up answer. After this the founder just edits the spec; we never ask a second question. */
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "founder");
  await rateLimit(`brief:${user.id}`, 20, 3600);
  const b = await ownBrief(uuidParam((await params).id), user.id);
  if (b.status !== "drafting" || !b.followup || b.followup_answer) throw new HttpError(409, "No follow-up question is open");
  const { text } = await body(req, z.object({ text: z.string().trim().min(2).max(3000) }), 8000);
  const combined = `${b.transcript}\n\nFollow-up question: ${b.followup}\nFounder's answer: ${text}`;
  const { spec, ok } = await extractBrief(combined, b.spec.founder_timezone || "UTC");
  const merged = ok ? { ...spec, product: { ...spec.product, url: spec.product.url || b.spec.product.url } } : b.spec;
  await q("UPDATE test_briefs SET followup_answer = $2, transcript = $3, spec = $4, updated_at = now() WHERE id = $1", [b.id, text, combined, JSON.stringify(merged)]);
  return json({ spec: merged, missing: missingEssentials(merged) });
});
