import { route, apiUser, json, uuidParam, HttpError } from "@/lib/http";
import { one } from "@/lib/db";
import { trackEvent } from "@/lib/ch";
import { testerHash } from "@/lib/crypto";

type Ctx = { params: Promise<{ id: string }> };

/** Tester nudges the founder about an owed reward. At most once per 24 h. */
export const POST = route<Ctx>(async (req, { params }) => {
  const id = uuidParam((await params).id);
  const user = await apiUser(req, "tester");
  const row = await one<{ test_id: string; reminded_at: string | null }>(
    `UPDATE payouts SET reminded_at = now()
     WHERE id = $1 AND tester_id = $2 AND status = 'owed' AND credits > 0
       AND (reminded_at IS NULL OR reminded_at < now() - interval '24 hours')
     RETURNING test_id, reminded_at`,
    [id, user.id],
  );
  if (!row) throw new HttpError(409, "You can remind the founder once a day, for rewards still waiting");
  trackEvent({ test_id: row.test_id, tester_id_hash: testerHash(user.id), source: "app", type: "payout", name: "reminded" });
  return json({ ok: true, reminded_at: row.reminded_at });
});
