import { route, json, apiUser, uuidParam, HttpError } from "@/lib/http";
import { one } from "@/lib/db";
import { decryptJson } from "@/lib/crypto";

// D26: payout details are shown only to a founder who owes this tester (or paid them in the last 30 days). Never logged.
type Ctx = { params: Promise<{ id: string }> };
export const GET = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "founder");
  const id = uuidParam((await params).id);
  const r = await one<{ payout_enc: string | null; payout_pref: Record<string, string> | null; method: string; email: string; name: string }>(
    `SELECT tp.payout_enc, tp.payout_pref, pa.method, u.email, u.name
     FROM payouts pa JOIN tests t ON t.id = pa.test_id JOIN users u ON u.id = pa.tester_id
     LEFT JOIN tester_profiles tp ON tp.user_id = pa.tester_id
     WHERE pa.id = $1 AND t.founder_id = $2 AND pa.credits > 0
       AND (pa.status = 'owed' OR pa.marked_paid_at > now() - interval '30 days')`,
    [id, user.id],
  );
  if (!r) throw new HttpError(404, "Not available");
  let details: Record<string, unknown> | null = null;
  try {
    details = decryptJson<Record<string, unknown>>(r.payout_enc);
  } catch {
    details = null;
  }
  return json(
    { name: r.name, method: r.method, preferred: r.payout_pref?.[r.method] ?? null, details: details ?? {}, contact_email: r.email },
    { headers: { "cache-control": "no-store" } },
  );
});
