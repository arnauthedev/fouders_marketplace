import { z } from "zod";
import { route, apiUser, body, json, uuidParam, HttpError } from "@/lib/http";
import { tx, one } from "@/lib/db";
import { trackEvent } from "@/lib/ch";
import { testerHash } from "@/lib/crypto";
import { matchForTest } from "@/lib/matching";

type Ctx = { params: Promise<{ id: string }> };

const Body = z.object({
  consent: z.object({ recording: z.literal(true), rewards: z.literal(true), time: z.literal(true) }),
  join_option: z.enum(["web", "testflight", "play", "download"]).default("web"),
});

/** A tester joins a test: this is the match (one tester × one founder's test). */
export const POST = route<Ctx>(async (req, { params }) => {
  const testId = uuidParam((await params).id);
  const user = await apiUser(req, "tester");
  const b = await body(req, Body, 2000);
  // Founder filters are enforced on the server too (D13). Spots are checked inside the transaction.
  const m = await matchForTest(user.id, testId);
  if (m?.excluded && m.excluded !== "No spots left") {
    const already = await one<{ id: string }>("SELECT id FROM sessions WHERE test_id = $1 AND tester_id = $2", [testId, user.id]);
    if (!already) throw new HttpError(409, m.excluded);
  }

  const invOnly = await one<{ matching_mode: string }>("SELECT matching_mode FROM tests WHERE id = $1", [testId]);
  if (invOnly?.matching_mode === "invite") throw new HttpError(409, "This test is by invitation. Open it from your invites.");
  const out = await tx(async (c) => {
    const t = (
      await c.query<{ id: string; status: string; spots: number; founder_id: string; category: string; is_sample: boolean; join_options: { kind: string }[] }>(
        "SELECT id, status, spots, founder_id, category, is_sample, join_options FROM tests WHERE id = $1 FOR UPDATE",
        [testId],
      )
    ).rows[0];
    if (!t) throw new HttpError(404, "Test not found");
    const existing = (await c.query<{ id: string; status: string }>("SELECT id, status FROM sessions WHERE test_id = $1 AND tester_id = $2", [testId, user.id])).rows[0];
    if (existing) return { sessionId: existing.id, status: existing.status, existing: true, isSample: t.is_sample };
    if (t.status !== "live") throw new HttpError(409, "This test is not open right now");
    if (t.founder_id === user.id) throw new HttpError(409, "You can't test your own product");
    const kinds = (t.join_options ?? [{ kind: "web" }]).map((o) => o.kind);
    if (!kinds.includes(b.join_option)) throw new HttpError(400, "That way of joining isn't offered for this test");
    const taken = (await c.query<{ n: number }>("SELECT count(*)::int AS n FROM sessions WHERE test_id = $1 AND status <> 'abandoned'", [testId])).rows[0].n;
    if (taken >= t.spots) throw new HttpError(409, "All spots are taken");
    const country = (await c.query<{ country: string }>("SELECT country FROM tester_profiles WHERE user_id = $1", [user.id])).rows[0]?.country ?? "";
    const consent = { ...b.consent, at: new Date().toISOString() };
    const s = (
      await c.query<{ id: string }>(
        `INSERT INTO sessions (test_id, tester_id, status, consent, join_option, country) VALUES ($1, $2, 'joined', $3, $4, $5) RETURNING id`,
        [testId, user.id, JSON.stringify(consent), b.join_option, country],
      )
    ).rows[0];
    await c.query(
      `UPDATE tester_profiles SET tests_started = tests_started + 1,
         categories_tested = CASE WHEN $2 = ANY(categories_tested) THEN categories_tested ELSE array_append(categories_tested, $2) END
       WHERE user_id = $1`,
      [user.id, (t.category || "general").toLowerCase()],
    );
    return { sessionId: s.id, status: "joined", existing: false, isSample: t.is_sample, country };
  });

  if (!out.existing) {
    trackEvent({ test_id: testId, session_id: out.sessionId, tester_id_hash: testerHash(user.id), source: "app", type: "match", name: "joined", props: { join_option: b.join_option, channel: user.channel }, country: out.country, is_sample: out.isSample });
  }
  return json({ sessionId: out.sessionId, status: out.status, next: `/t/tests/${testId}/live` });
});
