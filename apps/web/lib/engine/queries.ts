import "server-only";
import { one, q } from "./../db";
import { HttpError } from "../http";
import type { Spec } from "./types.ts";

export type BriefRow = { id: string; founder_id: string; transcript: string; followup: string; followup_answer: string; spec: Spec; status: string; thin_pool: boolean; test_id: string | null; match_error: string; created_at: string };
export const BRIEF_COLS = "id, founder_id, transcript, followup, followup_answer, spec, status, thin_pool, test_id, match_error, created_at";

export async function ownBrief(id: string, founderId: string): Promise<BriefRow> {
  const b = await one<BriefRow>(`SELECT ${BRIEF_COLS} FROM test_briefs WHERE id = $1 AND founder_id = $2`, [id, founderId]);
  if (!b) throw new HttpError(404, "Brief not found");
  return b;
}

export type MatchView = {
  id: string; tester_id: string; first_name: string; role: string; company: string; domains: string[]; quality: number | null; score: number; breakdown: Record<string, number>;
  reason: string; risk: string; slot: string; approved: boolean; status: string; decline_reason: string; session_id: string | null; sample_score: number | null;
  feedback: { text: string; score: number; credits: number } | null; rating: { id: string; rating: number; tags: string[]; note: string; pilot_status: string } | null;
};

/** What the founder may see about a matched tester: first name, role, company, domains, quality, the match reason and, once submitted, feedback. Never email. */
export async function matchViews(briefId: string): Promise<MatchView[]> {
  return q<MatchView>(
    `SELECT m.id, m.tester_id, split_part(u.name, ' ', 1) AS first_name, o.role, o.company, o.domains, o.quality, m.score, m.breakdown, m.reason, m.risk, m.slot, m.approved,
            m.status, m.decline_reason, m.session_id, (SELECT score FROM tester_sample_tasks s WHERE s.user_id = m.tester_id) AS sample_score,
            CASE WHEN f.id IS NULL THEN NULL ELSE jsonb_build_object('text', left(f.text, 2000), 'score', f.score::float, 'credits', f.credits) END AS feedback,
            CASE WHEN r.id IS NULL THEN NULL ELSE jsonb_build_object('id', r.id, 'rating', r.rating, 'tags', r.tags, 'note', r.note, 'pilot_status', r.pilot_status) END AS rating
     FROM test_matches m JOIN users u ON u.id = m.tester_id JOIN tester_onboarding o ON o.user_id = m.tester_id
     LEFT JOIN feedback f ON f.session_id = m.session_id LEFT JOIN tester_ratings r ON r.match_id = m.id
     WHERE m.brief_id = $1 ORDER BY (m.status = 'shortlisted') DESC, m.approved DESC, m.score DESC`,
    [briefId],
  );
}
