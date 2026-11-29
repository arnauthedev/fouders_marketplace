import { z } from "zod";
import { route, json, body, HttpError } from "@/lib/http";
import { one, q } from "@/lib/db";
import { assertAdmin } from "@/lib/admin";
import { composeEmail, sendMail, canSendLive, inviteLink, CAND_COLS, type Candidate } from "@/lib/sourcing";

/** Approve one candidate's (edited) email. Sends only when live sending is configured; otherwise a dry run that returns the exact email and invite link. */
export const POST = route(async (req) => {
  await assertAdmin(req);
  const b = await body(req, z.object({ id: z.string().uuid(), subject: z.string().trim().min(3).max(150), body: z.string().trim().min(20).max(3000) }), 8000);
  const c = await one<Candidate>(`SELECT ${CAND_COLS} FROM sourcing_candidates WHERE id = $1 AND status IN ('found','approved')`, [b.id]);
  if (!c) throw new HttpError(409, "This candidate was already emailed, opted out or deleted");
  const mail = composeEmail(c, b.subject, b.body);
  await q("UPDATE sourcing_candidates SET status = 'approved', draft_subject = $2, draft_body = $3 WHERE id = $1", [c.id, b.subject, b.body]);
  if (!c.email || !canSendLive()) {
    return json({ sent: false, dryRun: true, reason: !c.email ? "No public email for this person" : "Live sending is off (set SMTP_URL and SOURCING_SEND_LIVE=true)", link: inviteLink(c.id), email: mail });
  }
  await sendMail(c.email, c, mail);
  await q("UPDATE sourcing_candidates SET status = 'emailed', emailed_at = now() WHERE id = $1", [c.id]);
  return json({ sent: true, link: inviteLink(c.id), email: mail });
});
