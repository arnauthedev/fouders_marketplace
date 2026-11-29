import { z } from "zod";
import { route, apiUser, body, json, uuidParam } from "@/lib/http";
import { q } from "@/lib/db";
import { SpecSchema } from "@/lib/engine/spec";
import { ownBrief, matchViews } from "@/lib/engine/queries";

type Ctx = { params: Promise<{ id: string }> };

/** Poll target for the founder UI: brief state plus matches. */
export const GET = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "founder");
  const b = await ownBrief(uuidParam((await params).id), user.id);
  return json({ brief: b, matches: b.status === "drafting" || b.status === "confirmed" ? [] : await matchViews(b.id) });
});

/** Save the founder's edits to the spec. From the shortlist, `reopen` goes back to editing (matching re-runs on the next confirm). */
export const PUT = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "founder");
  const b = await ownBrief(uuidParam((await params).id), user.id);
  if (b.status === "launched" || b.status === "closed") return json({ error: "This test is already launched" }, 409);
  const { spec, reopen } = await body(req, z.object({ spec: SpecSchema, reopen: z.boolean().optional() }), 20_000);
  await q("UPDATE test_briefs SET spec = $2, status = CASE WHEN $3 THEN 'drafting' ELSE status END, updated_at = now() WHERE id = $1", [b.id, JSON.stringify(spec), !!reopen]);
  return json({ ok: true });
});
