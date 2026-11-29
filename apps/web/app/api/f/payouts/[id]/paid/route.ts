import { z } from "zod";
import { route, json, body, apiUser, uuidParam, HttpError } from "@/lib/http";
import { one } from "@/lib/db";
import { trackEvent } from "@/lib/ch";
import { testerHash } from "@/lib/crypto";

// The founder pays outside Alpha, then marks it here. Alpha never holds money (D3).
type Ctx = { params: Promise<{ id: string }> };
const Body = z.object({ paid: z.boolean() });
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "founder");
  const id = uuidParam((await params).id);
  const { paid } = await body(req, Body, 200);
  const r = await one<{ test_id: string; tester_id: string; credits: number; is_sample: boolean }>(
    `UPDATE payouts pa SET status = $1, marked_paid_at = CASE WHEN $1 = 'paid' THEN now() ELSE NULL END
     FROM tests t WHERE pa.id = $2 AND t.id = pa.test_id AND t.founder_id = $3
     RETURNING pa.test_id, pa.tester_id, pa.credits, pa.is_sample`,
    [paid ? "paid" : "owed", id, user.id],
  );
  if (!r) throw new HttpError(404, "Not found");
  if (paid) trackEvent({ test_id: r.test_id, source: "app", type: "payout_marked_paid", name: "paid", tester_id_hash: testerHash(r.tester_id), props: { credits: r.credits }, is_sample: r.is_sample });
  return json({ status: paid ? "paid" : "owed" });
});
