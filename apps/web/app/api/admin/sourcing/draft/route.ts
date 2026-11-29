import { z } from "zod";
import { route, json, body, HttpError } from "@/lib/http";
import { one, q } from "@/lib/db";
import { assertAdmin } from "@/lib/admin";
import { rateLimit } from "@/lib/ratelimit";
import { draftEmail, CAND_COLS, DEFAULT_OFFER, type Candidate } from "@/lib/sourcing";

export const maxDuration = 120;

export const POST = route(async (req) => {
  await assertAdmin(req);
  await rateLimit("admin-draft", 200, 3600);
  const { ids, offer } = await body(req, z.object({ ids: z.array(z.string().uuid()).min(1).max(25), offer: z.string().trim().max(300).optional() }), 4000);
  const out: { id: string; subject: string; body: string; error?: string }[] = [];
  for (const id of ids) {
    const c = await one<Candidate>(`SELECT ${CAND_COLS} FROM sourcing_candidates WHERE id = $1 AND status IN ('found','approved')`, [id]);
    if (!c) { out.push({ id, subject: "", body: "", error: "Not available" }); continue; }
    const r = await one<{ product: string; prompt: string; persona: { summary: string } }>("SELECT product, prompt, persona FROM sourcing_requests WHERE id = $1", [c.request_id]);
    if (!r) throw new HttpError(404, "Request not found");
    try {
      const d = await draftEmail(c, { product: r.product, prompt: r.prompt, persona: r.persona, offer: offer || DEFAULT_OFFER });
      await q("UPDATE sourcing_candidates SET draft_subject = $2, draft_body = $3 WHERE id = $1", [id, d.subject, d.body]);
      out.push({ id, subject: d.subject, body: d.body });
    } catch (e) {
      console.error("[sourcing] draft failed:", e instanceof Error ? e.message : e);
      out.push({ id, subject: "", body: "", error: "Drafting failed, write this one by hand" });
    }
  }
  return json({ drafts: out });
});
