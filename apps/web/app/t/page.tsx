import Link from "next/link";
import { requirePageUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { TesterShell } from "@/components/tester-shell";
import { rankTestsForTester } from "@/lib/matching";
import { eur } from "@/lib/credits";
import { DEVICES } from "@/lib/tester-options";
import { testerStats, openSessions, continueHref, greeting } from "./_lib";
import { HomeTests } from "./_components/home-tests";

export const metadata = { title: "Home" };
export const dynamic = "force-dynamic";

export default async function TesterHome() {
  const user = await requirePageUser("tester", "/t");
  const [ranked, stats, open, notices] = await Promise.all([
    rankTestsForTester(user.id),
    testerStats(user.id),
    openSessions(user.id),
    q<{ id: string; title: string; credits: number; status: string; marked_paid_at: string | null }>(
      `SELECT pa.id, t.title, pa.credits, pa.status, pa.marked_paid_at FROM payouts pa JOIN tests t ON t.id = pa.test_id
       JOIN sessions s ON s.test_id = pa.test_id AND s.tester_id = pa.tester_id AND s.status = 'done'
       WHERE pa.tester_id = $1 AND pa.credits > 0 AND (pa.status = 'owed' OR pa.marked_paid_at > now() - interval '7 days')
       ORDER BY COALESCE(pa.marked_paid_at, now()) DESC LIMIT 3`,
      [user.id],
    ),
  ]);
  const firstName = (user.name || "").split(" ")[0];
  const top = ranked.slice(0, 6);
  const upTo = top.reduce((a, t) => a + t.maxCredits, 0);
  const lvl = stats.level;
  const prevMin = [0, 50, 150, 400, 900][lvl.level - 1] ?? 0;
  const lvlPct = lvl.next ? Math.round(((stats.reputation - prevMin) / (lvl.next - prevMin)) * 100) : 100;
  const deviceLabels = stats.devices.map((d) => DEVICES.find((x) => x.id === d)?.label ?? d);

  return (
    <TesterShell user={user}>
      <div className="flex flex-col gap-5">
        <section className="flex flex-col gap-4 rounded-[22px] bg-ink p-5 text-white sm:p-7">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0 flex-[1_1_320px]">
              <div className="text-[13px] font-medium text-faint">{greeting()}{firstName ? `, ${firstName}` : ""}</div>
              <h1 className="m-0 mt-1 text-[26px] font-extrabold leading-tight tracking-[-0.02em] sm:text-[32px]">
                {ranked.length === 0 ? "No open tests match you right now." : `${ranked.length} test${ranked.length === 1 ? "" : "s"} match your skills today.`}
              </h1>
            </div>
            <div className="flex flex-wrap gap-2">
              {upTo > 0 && <span className="num rounded-full bg-amber px-3 py-1.5 text-[13px] font-bold text-[#1A1206]">Up to {eur(upTo)} waiting</span>}
              {deviceLabels.length > 0 && <span className="rounded-full bg-white/10 px-3 py-1.5 text-[13px] font-semibold">{deviceLabels.join(" · ")}</span>}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-[2fr_1fr_1fr]">
            <div className="col-span-2 rounded-[16px] bg-white/10 p-4 sm:col-span-1">
              <div className="flex justify-between text-[13px] font-semibold">
                <span>Level {lvl.level} · {lvl.name}</span>
                <span className="num text-faint">{lvl.next ? `${stats.reputation} / ${lvl.next} XP` : `${stats.reputation} XP`}</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-cobalt" style={{ width: `${lvlPct}%` }} /></div>
              <div className="mt-2 text-[12.5px] text-faint">Higher levels get first access to better-paying tests.</div>
            </div>
            <div className="rounded-[16px] bg-white/10 p-4">
              <div className="num text-[26px] font-extrabold">{stats.streak}</div>
              <div className="text-[12.5px] text-faint">day streak</div>
            </div>
            <div className="rounded-[16px] bg-white/10 p-4">
              <div className="num text-[26px] font-extrabold">{stats.finished ? stats.avgInsight.toFixed(1) : "–"}</div>
              <div className="text-[12.5px] text-faint">avg insight</div>
            </div>
          </div>
        </section>

        {!stats.onboarded && (
          <div className="flex flex-wrap items-center gap-3 rounded-[18px] bg-cobalt-tint px-4 py-3 text-[13.5px]">
            <span className="flex-1">Add your skills and devices so we can rank tests for you.</span>
            <Link href="/t/start" className="inline-flex h-9 items-center rounded-full bg-ink px-4 text-[13px] font-bold text-white no-underline">Finish profile</Link>
          </div>
        )}

        {open.length > 0 && (
          <section aria-label="Continue" className="flex flex-col gap-2">
            {open.map((s) => (
              <Link key={s.id} href={continueHref(s)} className="flex items-center gap-3 rounded-[18px] bg-white px-4 py-3 text-ink no-underline shadow-card">
                <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-green" />
                <span className="flex-1"><b>{s.title}</b> <span className="text-mute">· {s.status === "feedback" ? "interview waiting" : "test in progress"}</span></span>
                <span className="text-[13px] font-bold text-cobalt">Continue →</span>
              </Link>
            ))}
          </section>
        )}

        <HomeTests tests={top} hasMore={ranked.length > top.length} />

        {notices.length > 0 && (
          <section aria-label="Rewards" className="grid gap-3 sm:grid-cols-2">
            {notices.map((n) => (
              <Link key={n.id} href="/t/rewards" className="flex items-center gap-3 rounded-[18px] bg-white px-4 py-3.5 text-ink no-underline shadow-card">
                <span aria-hidden className={`inline-flex h-10 w-10 items-center justify-center rounded-[12px] ${n.status === "paid" ? "bg-green-tint text-green-ink" : "bg-amber-tint text-amber-ink"}`}>
                  {n.status === "paid" ? "✓" : "€"}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="num font-bold">{eur(n.credits)} from {n.title} {n.status === "paid" ? "was marked paid" : "is on its way"}</div>
                  <div className="text-[12.5px] text-mute">{n.status === "paid" ? "Check your account and confirm it arrived." : "The founder pays you directly, outside Alpha."}</div>
                </div>
              </Link>
            ))}
          </section>
        )}
      </div>
    </TesterShell>
  );
}
