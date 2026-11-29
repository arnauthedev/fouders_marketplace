import "server-only";
import { z } from "zod";
import { one, q, tx } from "./db";
import { MODELS } from "./env";
import { trackEvent } from "./ch";
import { testerHash } from "./crypto";
import { feedbackCredits, levelFor, raised } from "./credits";
import { settleSession, type SessionTotals } from "./session-core";
import { HttpError } from "./http";
import { fence, generateJson } from "./ai/gemini";
import { finalScore, type ExistingIssue, type Turn } from "./ai/scoring";
import { list, num, str } from "./ai/lenient";

// Merging feedback and struggle moments into the test's ranked issues ("what to fix first"),
// first-finder bonus (D11), and closing the session.

export async function testIssues(testId: string): Promise<ExistingIssue[]> {
  return q<ExistingIssue>("SELECT id, title, detail, count FROM issues WHERE test_id = $1 ORDER BY count DESC, created_at LIMIT 60", [testId]);
}

export type FeedbackResult = {
  score: number; rubric: Record<string, number>; reasons: Record<string, string>; credits: number;
  firstFinder: boolean; firstFinderCredits: number; publicKnown: string[]; totals: SessionTotals; aiText: boolean;
};

export async function submitFeedback(opts: { sessionId: string; testerId: string; text: string; turns: Turn[]; mode: "voice" | "text" }): Promise<FeedbackResult> {
  const s = await one<{ id: string; test_id: string; status: string; is_sample: boolean }>(
    "SELECT id, test_id, status, is_sample FROM sessions WHERE id = $1 AND tester_id = $2",
    [opts.sessionId, opts.testerId],
  );
  if (!s) throw new HttpError(404, "Session not found");
  if (s.status === "done") throw new HttpError(409, "Feedback was already sent for this test");
  if (s.status !== "live" && s.status !== "feedback") throw new HttpError(409, "Start the test first");
  const t = await one<{ title: string; product_url: string; product_name: string; feedback_pool: number; first_finder_bonus: number; offer_raise_pct: number; category: string }>(
    `SELECT t.title, t.product_url, p.name AS product_name, t.feedback_pool, t.first_finder_bonus, t.offer_raise_pct, t.category
     FROM tests t JOIN products p ON p.id = t.product_id WHERE t.id = $1`,
    [s.test_id],
  );
  if (!t) throw new HttpError(404, "Test not found");

  const existing = await testIssues(s.test_id);
  let fs: Awaited<ReturnType<typeof finalScore>>;
  try {
    fs = await finalScore({ productName: t.product_name, productUrl: t.product_url, text: opts.text, turns: opts.turns, issues: existing });
  } catch (e) {
    console.error("[feedback] scoring failed:", e instanceof Error ? e.message.slice(0, 200) : e);
    throw new HttpError(503, "Scoring is busy right now. Your answers are kept on this page, please try again in a moment.");
  }
  const credits = feedbackCredits(fs.score, raised(t.feedback_pool, t.offer_raise_pct));

  const out = await tx(async (c) => {
    const issueIds: string[] = [];
    let firstFinder = false;
    for (const r of fs.reported) {
      const quote = { session_id: s.id, text: r.quote || r.title };
      if (r.matches_issue_id) {
        await c.query(
          `UPDATE issues SET count = count + 1, quotes = quotes || $2::jsonb, severity = GREATEST(severity, $3) WHERE id = $1 AND test_id = $4`,
          [r.matches_issue_id, JSON.stringify([quote]), r.severity, s.test_id],
        );
        issueIds.push(r.matches_issue_id);
      } else {
        const ff = !r.public_known;
        if (ff) firstFinder = true;
        const row = await c.query<{ id: string }>(
          `INSERT INTO issues (test_id, title, detail, severity, count, quotes, first_finder_session_id, public_known, public_source, suggested_fix, is_sample)
           VALUES ($1, $2, $3, $4, 1, $5, $6, $7, $8, $9, $10) RETURNING id`,
          [s.test_id, r.title, r.detail, r.severity, JSON.stringify([quote]), ff ? s.id : null, r.public_known, r.public_source, r.suggested_fix, s.is_sample],
        );
        issueIds.push(row.rows[0].id);
      }
    }
    const ffCredits = firstFinder ? raised(t.first_finder_bonus, t.offer_raise_pct) : 0;
    await c.query(
      `INSERT INTO feedback (session_id, text, voice_transcript, rubric, reasons, score, credits, first_finder, first_finder_credits, issue_ids, ai_text_flag, coach, mode)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       ON CONFLICT (session_id) DO UPDATE SET text = EXCLUDED.text, voice_transcript = EXCLUDED.voice_transcript, rubric = EXCLUDED.rubric,
         reasons = EXCLUDED.reasons, score = EXCLUDED.score, credits = EXCLUDED.credits, first_finder = EXCLUDED.first_finder,
         first_finder_credits = EXCLUDED.first_finder_credits, issue_ids = EXCLUDED.issue_ids, ai_text_flag = EXCLUDED.ai_text_flag,
         coach = EXCLUDED.coach, mode = EXCLUDED.mode`,
      [s.id, opts.text, JSON.stringify(opts.turns), JSON.stringify(fs.rubric), JSON.stringify(fs.reasons), fs.score, credits, firstFinder, ffCredits,
        issueIds, fs.aiText, JSON.stringify(fs.tips), opts.mode],
    );
    await c.query("UPDATE sessions SET status = 'done', finished_at = now() WHERE id = $1", [s.id]);
    await c.query("UPDATE test_matches SET status = 'completed', responded_at = COALESCE(responded_at, now()) WHERE session_id = $1 AND status = 'accepted'", [s.id]);
    return { firstFinder, ffCredits };
  });

  const totals = await settleSession(s.id);
  await updateTesterProfile(opts.testerId, t.category);
  trackEvent({
    test_id: s.test_id, session_id: s.id, tester_id_hash: testerHash(opts.testerId), source: "session", type: "feedback", name: "feedback_submitted",
    props: { score: fs.score, credits, first_finder: out.firstFinder, mode: opts.mode, issues: fs.reported.length }, is_sample: s.is_sample,
  });
  // Continuous improvement hook (fork D2 / D23). Optional module.
  import("@/lib/improve-trigger")
    .then((m) => (m as unknown as { onSessionDone?: (id: string) => unknown }).onSessionDone?.(s.id))
    .catch(() => {});

  return {
    score: fs.score, rubric: fs.rubric, reasons: fs.reasons, credits, firstFinder: out.firstFinder, firstFinderCredits: out.ffCredits,
    publicKnown: fs.reported.filter((r) => r.public_known).map((r) => r.title), totals, aiText: fs.aiText,
  };
}

/** Recompute tester stats from data (idempotent). Reputation: completion + insight (D12). */
export async function updateTesterProfile(testerId: string, category: string) {
  const st = await one<{ started: number; finished: number; avg: number | null; rep: number }>(
    `SELECT
       (SELECT count(*)::int FROM sessions WHERE tester_id = $1) AS started,
       (SELECT count(*)::int FROM sessions WHERE tester_id = $1 AND status = 'done') AS finished,
       (SELECT avg(f.score + f.founder_adjustment)::float FROM feedback f JOIN sessions s ON s.id = f.session_id WHERE s.tester_id = $1) AS avg,
       (SELECT COALESCE(sum(round((f.score + f.founder_adjustment) * 5)), 0)::int FROM feedback f JOIN sessions s ON s.id = f.session_id
          WHERE s.tester_id = $1 AND NOT f.ai_text_flag) AS rep`,
    [testerId],
  );
  if (!st) return;
  const reputation = st.rep + st.finished * 10;
  await q(
    `UPDATE tester_profiles SET tests_started = $2, tests_finished = $3, avg_insight = $4, reputation = $5, level = $6,
       categories_tested = CASE WHEN $7 = ANY(categories_tested) THEN categories_tested ELSE array_append(categories_tested, $7) END,
       updated_at = now()
     WHERE user_id = $1`,
    [testerId, st.started, st.finished, Math.round((st.avg ?? 0) * 100) / 100, reputation, levelFor(reputation).level, category || "general"],
  );
}

const StruggleMatch = z.object({
  matches: list(z.object({ index: num(0, 99, -1), issue_id: z.preprocess((v) => (typeof v === "string" && v ? v : null), z.string().nullable()), title: str(140) }), 12),
});

/** Attach struggle moments from the recording to issues (no first-finder bonus for moments). */
export async function mergeStruggles(sessionId: string, struggles: { t: number; label: string; severity: number; quote?: string }[]) {
  const s = await one<{ test_id: string; is_sample: boolean }>("SELECT test_id, is_sample FROM sessions WHERE id = $1", [sessionId]);
  if (!s) return;
  const important = struggles.filter((x) => x.severity >= 2).slice(0, 6);
  if (!important.length) return;
  const issues = await testIssues(s.test_id);
  const r = await generateJson({
    model: MODELS.fast,
    system: "Match each struggle moment from a usability recording to a known issue id if it is the same problem, else null with a short neutral issue title (what is wrong, where). Return JSON {\"matches\": [{\"index\", \"issue_id\", \"title\"}]}.",
    parts: [
      fence("known_issues", JSON.stringify(issues.map((i) => ({ id: i.id, title: i.title }))), 6000),
      fence("struggles", JSON.stringify(important.map((x, index) => ({ index, label: x.label, quote: x.quote ?? "" }))), 4000),
    ],
    schema: StruggleMatch,
    temperature: 0,
    maxOutputTokens: 800,
    thinkingBudget: 0,
  });
  const known = new Set(issues.map((i) => i.id));
  for (const m of r.matches) {
    const st = important[m.index];
    if (!st) continue;
    const moment = [{ session_id: sessionId, t: Math.round(st.t), label: st.label }];
    if (m.issue_id && known.has(m.issue_id)) {
      await q("UPDATE issues SET moments = moments || $2::jsonb WHERE id = $1", [m.issue_id, JSON.stringify(moment)]);
    } else if (m.title) {
      const row = await one<{ id: string }>(
        `INSERT INTO issues (test_id, title, detail, severity, count, moments, is_sample) VALUES ($1, $2, $3, $4, 1, $5, $6) RETURNING id`,
        [s.test_id, m.title, st.quote ?? st.label, Math.min(4, st.severity + 1), JSON.stringify(moment), s.is_sample],
      );
      if (row) known.add(row.id);
    }
  }
}
