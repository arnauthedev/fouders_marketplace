import "server-only";
import { one, q } from "@/lib/db";
import { levelFor } from "@/lib/credits";

export type TesterStats = {
  name: string;
  onboarded: boolean;
  devices: string[];
  reputation: number;
  avgInsight: number;
  finished: number;
  balance: number;
  received: number;
  waiting: number;
  streak: number;
  weekDays: boolean[]; // Mon..Sun of this week: did the tester test that day
  level: ReturnType<typeof levelFor>;
};

/** Balance, level and streak for one tester. */
export async function testerStats(userId: string): Promise<TesterStats> {
  const [p, money, days] = await Promise.all([
    one<{ name: string; onboarded_at: string | null; devices: string[]; reputation: number; avg_insight: string; tests_finished: number }>(
      `SELECT u.name, tp.onboarded_at, COALESCE(tp.devices, '{}') AS devices, COALESCE(tp.reputation, 0) AS reputation,
              COALESCE(tp.avg_insight, 0) AS avg_insight, COALESCE(tp.tests_finished, 0) AS tests_finished
       FROM users u LEFT JOIN tester_profiles tp ON tp.user_id = u.id WHERE u.id = $1`,
      [userId],
    ),
    one<{ total: number; paid: number; owed: number }>(
      `SELECT COALESCE(sum(credits), 0)::int AS total,
              COALESCE(sum(credits) FILTER (WHERE status = 'paid'), 0)::int AS paid,
              COALESCE(sum(credits) FILTER (WHERE status = 'owed'), 0)::int AS owed
       FROM payouts WHERE tester_id = $1`,
      [userId],
    ),
    // Days with testing activity: a step claimed/verified or a session started.
    q<{ d: string }>(
      `SELECT DISTINCT to_char(d, 'YYYY-MM-DD') AS d FROM (
         SELECT s.started_at::date AS d FROM sessions s WHERE s.tester_id = $1
         UNION SELECT sc.claimed_at::date FROM step_completions sc JOIN sessions s ON s.id = sc.session_id WHERE s.tester_id = $1
       ) x WHERE d > now()::date - 60`,
      [userId],
    ),
  ]);
  const set = new Set(days.map((r) => r.d));
  const key = (dt: Date) => dt.toISOString().slice(0, 10);
  const today = new Date();
  let streak = 0;
  const cur = new Date(today);
  if (!set.has(key(cur))) cur.setUTCDate(cur.getUTCDate() - 1); // a streak survives until the day ends
  while (set.has(key(cur))) {
    streak++;
    cur.setUTCDate(cur.getUTCDate() - 1);
  }
  const monday = new Date(today);
  monday.setUTCDate(today.getUTCDate() - ((today.getUTCDay() + 6) % 7));
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setUTCDate(monday.getUTCDate() + i);
    return set.has(key(d));
  });
  const reputation = p?.reputation ?? 0;
  return {
    name: p?.name ?? "",
    onboarded: !!p?.onboarded_at,
    devices: p?.devices ?? [],
    reputation,
    avgInsight: Number(p?.avg_insight ?? 0),
    finished: p?.tests_finished ?? 0,
    balance: money?.total ?? 0,
    received: money?.paid ?? 0,
    waiting: money?.owed ?? 0,
    streak,
    weekDays,
    level: levelFor(reputation),
  };
}

export type OpenSession = { id: string; test_id: string; title: string; status: string; started_at: string };

/** Sessions the tester started but has not finished. */
export async function openSessions(userId: string): Promise<OpenSession[]> {
  return q<OpenSession>(
    `SELECT s.id, s.test_id, t.title, s.status, s.started_at FROM sessions s JOIN tests t ON t.id = s.test_id
     WHERE s.tester_id = $1 AND s.status IN ('joined', 'live', 'feedback') ORDER BY s.started_at DESC LIMIT 5`,
    [userId],
  );
}
export const continueHref = (s: { test_id: string; status: string }) => `/t/tests/${s.test_id}/${s.status === "feedback" ? "feedback" : "live"}`;

export function greeting(): string {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Europe/Berlin" }).format(new Date()));
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}
