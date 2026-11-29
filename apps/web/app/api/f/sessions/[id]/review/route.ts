import { z } from "zod";
import { route, json, body, apiUser, uuidParam, HttpError } from "@/lib/http";
import { one } from "@/lib/db";

// Founder approves or disputes a session's credits (HSession). The tester sees the note.
type Ctx = { params: Promise<{ id: string }> };
const Body = z.object({ review: z.enum(["approved", "disputed", "none"]), note: z.string().trim().max(500).default("") });
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "founder");
  const id = uuidParam((await params).id);
  const b = await body(req, Body, 2000);
  if (b.review === "disputed" && b.note.length < 5) throw new HttpError(400, "Say why you dispute the credits; the tester sees your reason");
  const r = await one(
    `UPDATE sessions s SET founder_review = $1, founder_note = $2 FROM tests t
     WHERE s.id = $3 AND t.id = s.test_id AND t.founder_id = $4 RETURNING s.id`,
    [b.review, b.note, id, user.id],
  );
  if (!r) throw new HttpError(404, "Not found");
  return json({ ok: true });
});
