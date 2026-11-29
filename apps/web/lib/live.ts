import "server-only";
import { one, q } from "./db";
import { HttpError } from "./http";

// Fork B: loading a tester's own session with its test and steps (ownership enforced in SQL).

export type LiveStep = {
  id: string; ord: number; label: string; description: string; credits: number;
  verification: "recording" | "sdk"; sdk_event: string | null; day_offset: number;
};
export type LiveSession = {
  id: string; test_id: string; tester_id: string; status: "joined" | "live" | "feedback" | "done" | "abandoned";
  consent: { recording?: boolean; rewards?: boolean; time?: boolean };
  join_option: string; recording_key: string | null; recording_mime: string | null; recording_bytes: number;
  recording_parts: { key: string; bytes: number; mime: string }[]; recording_mode: string; recording_deleted: boolean;
  transcript: { t: number; text: string }[]; analysis: SessionAnalysis | Record<string, never>;
  analysis_status: string; analysis_error: string; is_sample: boolean; live_at: string | null; started_at: string;
};
export type LiveTest = {
  id: string; title: string; product_url: string; summary: string; learning_goals: string[]; category: string;
  feedback_pool: number; first_finder_bonus: number; offer_raise_pct: number; reward_type: string;
  verification_level: string; est_minutes: number; founder_id: string; founder_name: string; product_name: string;
  join_options: { kind: string; url?: string; label?: string }[]; status: string;
};
export type SessionAnalysis = {
  summary?: string;
  steps?: { ord: number; seen: boolean; t: number | null; confidence: number; note: string }[];
  struggles?: { t: number; label: string; severity: number; quote?: string }[];
  analyzed_at?: string;
  source?: "video" | "transcript";
};

const SESSION_COLS = `s.id, s.test_id, s.tester_id, s.status, s.consent, s.join_option, s.recording_key, s.recording_mime,
  s.recording_bytes::int AS recording_bytes, s.recording_parts, s.recording_mode, s.recording_deleted, s.transcript, s.analysis,
  s.analysis_status, s.analysis_error, s.is_sample, s.live_at, s.started_at`;
const TEST_COLS = `t.id, t.title, t.product_url, t.summary, t.learning_goals, t.category, t.feedback_pool, t.first_finder_bonus,
  t.offer_raise_pct, t.reward_type, t.verification_level, t.est_minutes, t.founder_id, t.join_options, t.status,
  u.name AS founder_name, p.name AS product_name`;

export async function getSteps(testId: string): Promise<LiveStep[]> {
  return q<LiveStep>(
    "SELECT id, ord, label, description, credits, verification, sdk_event, day_offset FROM steps WHERE test_id = $1 ORDER BY ord",
    [testId],
  );
}

export async function getTest(testId: string): Promise<LiveTest | null> {
  return one<LiveTest>(
    `SELECT ${TEST_COLS} FROM tests t JOIN users u ON u.id = t.founder_id JOIN products p ON p.id = t.product_id WHERE t.id = $1`,
    [testId],
  );
}

/** Session by id, only if it belongs to this tester. Throws 404 otherwise. */
export async function ownSession(sessionId: string, testerId: string): Promise<LiveSession> {
  const s = await one<LiveSession>(`SELECT ${SESSION_COLS} FROM sessions s WHERE s.id = $1 AND s.tester_id = $2`, [sessionId, testerId]);
  if (!s) throw new HttpError(404, "Session not found");
  return s;
}

/** The tester's session for a test (pages use the test id in the URL). */
export async function sessionForTest(testId: string, testerId: string): Promise<LiveSession | null> {
  return one<LiveSession>(`SELECT ${SESSION_COLS} FROM sessions s WHERE s.test_id = $1 AND s.tester_id = $2`, [testId, testerId]);
}

export async function stepStates(sessionId: string) {
  return q<{ step_id: string; status: "claimed" | "verified" | "rejected"; verified_by: string | null; evidence: Record<string, unknown>; credits: number }>(
    "SELECT step_id, status, verified_by, evidence, credits FROM step_completions WHERE session_id = $1",
    [sessionId],
  );
}

export function testLanguage(langs: string[] | null | undefined): string {
  const ok = ["en", "de", "fr", "es", "pt"];
  return (langs ?? []).map((l) => l.toLowerCase().slice(0, 2)).find((l) => ok.includes(l)) ?? "en";
}

/** Product link with the session id the SDK reads to auto-verify steps (D21). */
export function productLink(url: string, sessionId: string): string {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return "#";
    u.searchParams.set("alpha_session", sessionId);
    return u.toString();
  } catch {
    return "#";
  }
}
