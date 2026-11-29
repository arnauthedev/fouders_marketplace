import Link from "next/link";
import { requirePageUser } from "@/lib/auth";
import { q, one } from "@/lib/db";
import { TesterShell } from "@/components/tester-shell";
import { Empty, SampleBadge } from "@/components/ui";
import { crEur, eur } from "@/lib/credits";
import { sessionTotals } from "@/lib/session-core";
import { CASH_METHODS, PERK_METHODS } from "@/lib/tester-options";
import { testerStats, continueHref } from "../_lib";
import { RewardActions } from "./reward-actions";

export const metadata = { title: "Rewards" };
export const dynamic = "force-dynamic";

const LEVEL_MINS = [0, 50, 150, 400, 900];
const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];

export default async function RewardsPage() {
  const user = await requirePageUser("tester", "/t/rewards");
  const [stats, rows, pref] = await Promise.all([
    testerStats(user.id),
    q<{
      payout_id: string | null; test_id: string; title: string; founder: string; reward_type: string; perk_description: string;
      credits: number; status: string | null; method: string | null; reminded_at: string | null; marked_paid_at: string | null;
      session_id: string; session_status: string; started_at: string; is_sample: boolean;
    }>(
      `SELECT pa.id AS payout_id, t.id AS test_id, t.title, u.name AS founder, t.reward_type, t.perk_description,
              COALESCE(pa.credits, 0) AS credits, pa.status, pa.method, pa.reminded_at, pa.marked_paid_at,
              s.id AS session_id, s.status AS session_status, s.started_at, s.is_sample
       FROM sessions s JOIN tests t ON t.id = s.test_id JOIN users u ON u.id = t.founder_id
       LEFT JOIN payouts pa ON pa.test_id = s.test_id AND pa.tester_id = s.tester_id
       WHERE s.tester_id = $1 ORDER BY s.started_at DESC LIMIT 50`,
      [user.id],
    ),
    one<{ payout_pref: { cash?: string; perk?: string } }>("SELECT payout_pref FROM tester_profiles WHERE user_id = $1", [user.id]),
  ]);
  const totals = await Promise.all(rows.map((r) => sessionTotals(r.session_id)));
  const lvl = stats.level;
  const prevMin = LEVEL_MINS[lvl.level - 1] ?? 0;
  const lvlPct = lvl.next ? Math.max(0, Math.min(100, Math.round(((stats.reputation - prevMin) / (lvl.next - prevMin)) * 100))) : 100;
  const receivedPct = stats.balance ? (stats.received / stats.balance) * 100 : 0;
  const cashLabel = CASH_METHODS.find((m) => m.id === pref?.payout_pref?.cash)?.label ?? "your preferred method";
  const perkLabel = PERK_METHODS.find((m) => m.id === pref?.payout_pref?.perk)?.label ?? "code by email";
  const today = (new Date().getUTCDay() + 6) % 7;

  return (
    <TesterShell user={user}>
      <div className="mx-auto flex max-w-[760px] flex-col gap-4">
        <div className="flex items-baseline justify-between gap-3">
          <h1 className="m-0 text-[28px] font-extrabold tracking-[-0.02em]">Rewards</h1>
          <span className="text-[13px] text-mute">{user.name}</span>
        </div>

        <section aria-label="Balance" className="rounded-[18px] bg-white p-5 shadow-card">
          <div className="text-[13px] font-medium text-mute">All credits earned</div>
          <div className="num mt-1 text-[36px] font-extrabold tracking-[-0.02em]">
            {stats.balance.toLocaleString("en")} cr <span className="text-[20px] font-bold text-amber-ink">{eur(stats.balance)}</span>
          </div>
          <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-amber-tint" role="presentation">
            <span className="h-full bg-green" style={{ width: `${receivedPct}%` }} />
            <span className="h-full bg-amber" style={{ width: `${100 - receivedPct}%`, display: stats.waiting ? undefined : "none" }} />
          </div>
          <div className="num mt-2 flex flex-wrap justify-between gap-2 text-[13px]">
            <span className="font-semibold text-green-ink">{eur(stats.received)} received</span>
            <span className="font-semibold text-amber-ink">{eur(stats.waiting)} on its way</span>
          </div>
          <p className="mb-0 mt-3 text-[12.5px] text-mute">Alpha never holds money. Founders pay you directly ({cashLabel} for cash, {perkLabel.toLowerCase()} for perks) and mark it paid. <Link className="link" href="/t/start">Change payout details</Link></p>
        </section>

        <div className="grid gap-4 sm:grid-cols-2">
          <section aria-label="Level" className="flex items-center gap-4 rounded-[18px] bg-white p-5 shadow-card">
            <svg role="img" aria-label={`Level ${lvl.level}, ${lvlPct}% to the next level`} width="56" height="56" viewBox="0 0 56 56" className="shrink-0">
              <circle cx="28" cy="28" r="23" fill="none" stroke="#F4F4F5" strokeWidth="6" />
              <circle cx="28" cy="28" r="23" fill="none" stroke="#2D5BFF" strokeWidth="6" strokeLinecap="round" strokeDasharray={`${lvlPct} 100`} pathLength={100} transform="rotate(-90 28 28)" />
              <text x="28" y="33" textAnchor="middle" fontSize="16" fontWeight="600" fill="#18181B">{lvl.level}</text>
            </svg>
            <div>
              <div className="num font-bold">{lvl.name} · {lvl.next ? `${stats.reputation} / ${lvl.next} XP` : `${stats.reputation} XP`}</div>
              <div className="text-[12.5px] text-mute">XP comes from finished tests and insight scores. Higher levels get first access to better-paying tests.</div>
            </div>
          </section>
          <section aria-label="Streak" className="rounded-[18px] bg-white p-5 shadow-card">
            <div className="flex justify-between text-[13px]">
              <span className="font-bold">{stats.streak}-day streak</span>
              <span className="text-mute">this week</span>
            </div>
            <div className="mt-3 flex justify-between gap-1">
              {stats.weekDays.map((on, i) => (
                <div key={i} className="flex flex-col items-center gap-1 text-[11.5px] text-mute">
                  <span className={`h-8 w-8 rounded-full ${on ? "bg-amber" : i === today ? "border-2 border-dashed border-amber bg-white" : "bg-page"}`} />
                  {DAY_LETTERS[i]}
                </div>
              ))}
            </div>
          </section>
        </div>

        <section aria-label="By test" className="flex flex-col gap-3">
          <h2 className="m-0 text-[17px] font-extrabold">By test</h2>
          {rows.length === 0 ? (
            <Empty title="No rewards yet">
              Pick a test in <Link className="link" href="/t/discover">Discover</Link>. Credits land here as soon as a step is verified.
            </Empty>
          ) : (
            rows.map((r, i) => {
              const tt = totals[i];
              const inProgress = ["joined", "live", "feedback"].includes(r.session_status);
              const paid = r.status === "paid";
              const method = r.method === "perk" ? (r.perk_description || "perk") : "cash";
              return (
                <article key={r.session_id} className="flex flex-col gap-2 rounded-[18px] bg-white p-4 shadow-card">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="flex items-center gap-2 font-extrabold">{r.title}{r.is_sample && <SampleBadge />}</span>
                    <span className={`num font-bold ${paid ? "text-green-ink" : "text-amber-ink"}`}>{paid ? `Paid ${eur(r.credits)}` : crEur(tt.total)}</span>
                  </div>
                  <div className="num text-[12.5px] text-mute">
                    Steps {tt.steps} cr{tt.pending ? ` (+${tt.pending} cr being verified)` : ""} · insight {tt.feedback} cr{tt.firstFinder ? ` · first finder +${tt.firstFinder} cr` : ""} · by {r.founder}
                  </div>
                  {inProgress ? (
                    <Link href={continueHref({ test_id: r.test_id, status: r.session_status })} className="link text-[13px] font-semibold">Continue the test →</Link>
                  ) : r.payout_id && r.credits > 0 && !paid ? (
                    <RewardActions
                      payoutId={r.payout_id}
                      canChoose={r.reward_type === "choice"}
                      method={(r.method as "cash" | "perk") ?? "cash"}
                      perk={r.perk_description || "perk"}
                      amount={eur(r.credits)}
                      founder={r.founder}
                      remindedAt={r.reminded_at}
                    />
                  ) : paid ? (
                    <div className="text-[12.5px] text-mute">Marked paid as {method}{r.marked_paid_at ? ` on ${new Date(r.marked_paid_at).toLocaleDateString("en-GB")}` : ""}.</div>
                  ) : (
                    <div className="text-[12.5px] text-mute">No credits on this test.</div>
                  )}
                </article>
              );
            })
          )}
        </section>
      </div>
    </TesterShell>
  );
}
