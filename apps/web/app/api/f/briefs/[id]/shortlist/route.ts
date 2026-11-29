import { z } from "zod";
import { route, apiUser, body, json, uuidParam } from "@/lib/http";
import { q } from "@/lib/db";
import { ownBrief } from "@/lib/engine/queries";

type Ctx = { params: Promise<{ id: string }> };

/** Tick or untick shortlisted testers (approve / swap). Only this founder's own brief and still-shortlisted rows. */
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "founder");
  const b = await ownBrief(uuidParam((await params).id), user.id);
  const { approved } = await body(req, z.object({ approved: z.array(z.string().uuid()).max(100) }), 8000);
  await q(`UPDATE test_matches SET approved = (id = ANY($2::uuid[])) WHERE brief_id = $1 AND status = 'shortlisted'`, [b.id, approved]);
  return json({ ok: true });
});
