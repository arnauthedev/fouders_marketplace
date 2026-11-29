import Link from "next/link";
import { requirePageUser } from "@/lib/auth";
import { FounderShell } from "@/components/founder-shell";
import { Panel, Empty, SampleBadge } from "@/components/ui";
import { q } from "@/lib/db";
import { crEur, eur, levelFor, maxPerTester } from "@/lib/credits";
import { AutoRefresh, RaiseOffer } from "../_founder/widgets";
import { PayTo, MarkPaid } from "./payout-actions";

export const metadata = { title: "Testers & payouts" };

type Row = {
  id: string; test_id: string; test_title: string; tester_name: string; credits: number; method: "cash" | "perk"; status: "owed" | "paid";
  reminded_at: string | null; marked_paid_at: string | null; is_sample: boolean; reputation: number; steps: number; insight: number; ff: number;
  score: string | null; first_finder: boolean; session_status: string | null; steps_done: number; steps_total: number; pref: Record<string, string> | null; perk_description: string;
};

export default async function PayoutsPage() {
  const user = await requirePageUser("founder", "/f/payouts");
  const [rows, tests] = await Promise.all([
    q<Row>(
      `SELECT pa.id, pa.test_id, t.title AS test_title, u.name AS tester_name, pa.credits, pa.method, pa.status, pa.reminded_at, pa.marked_paid_at, pa.is_sample,
              COALESCE(tp.reputation, 0) AS reputation, tp.payout_pref AS pref, t.perk_description,
              COALESCE((SELECT sum(sc.credits) FROM step_completions sc WHERE sc.session_id = s.id AND sc.status = 'verified'), 0)::int AS steps,
              COALESCE(f.credits, 0)::int AS insight, COALESCE(f.first_finder_credits, 0)::int AS ff,
              (LEAST(10, GREATEST(0, f.score + f.founder_adjustment)))::text AS score, COALESCE(f.first_finder, false) AS first_finder, s.status AS session_status,
              (SELECT count(*)::int FROM step_completions sc WHERE sc.session_id = s.id AND sc.status = 'verified') AS steps_done,
              (SELECT count(*)::int FROM steps st WHERE st.test_id = t.id) AS steps_total
       FROM payouts pa JOIN tests t ON t.id = pa.test_id JOIN users u ON u.id = pa.tester_id
       LEFT JOIN tester_profiles tp ON tp.user_id = pa.tester_id
       LEFT JOIN sessions s ON s.test_id = pa.test_id AND s.tester_id = pa.tester_id
       LEFT JOIN feedback f ON f.session_id = s.id
       WHERE t.founder_id = $1 AND pa.credits > 0
       ORDER BY t.created_at DESC, pa.status ASC, pa.credits DESC`,
      [user.id],
    ),
    q<{ id: string; title: string; status: string; spots: number; budget_cap_credits: number; offer_raise_pct: number; published_at: string | null; joined: number; finished: number; step_sum: number; feedback_pool: number; first_finder_bonus: number }>(
      `SELECT t.id, t.title, t.status, t.spots, t.budget_cap_credits, t.offer_raise_pct, t.published_at, t.feedback_pool, t.first_finder_bonus,
              (SELECT count(*)::int FROM sessions s WHERE s.test_id = t.id) AS joined,
              (SELECT count(*)::int FROM sessions s WHERE s.test_id = t.id AND s.status = 'done') AS finished,
              (SELECT COALESCE(sum(credits), 0)::int FROM steps WHERE test_id = t.id) AS step_sum
       FROM tests t WHERE t.founder_id = $1 ORDER BY t.created_at DESC`,
      [user.id],
    ),
  ]);
  const owed = rows.filter((r) => r.status === "owed").reduce((a, r) => a + r.credits, 0);
  const waiting = rows.filter((r) => r.status === "owed").length;
  const paid = rows.filter((r) => r.status === "paid").reduce((a, r) => a + r.credits, 0);
  const cap = tests.reduce((a, t) => a + t.budget_cap_credits, 0);
  const used = owed + paid;
  const finished = tests.reduce((a, t) => a + t.finished, 0);
  const finishedCredits = rows.filter((r) => r.session_status === "done").reduce((a, r) => a + r.credits, 0);
  const slow = tests.find((t) => {
    const h = t.published_at ? (Date.now() - new Date(t.published_at).getTime()) / 3.6e6 : 0;
    return t.status === "live" && h >= 2 && t.joined < t.spots * Math.min(1, h / 24) * 0.5;
  });
  const byTest = new Map<string, Row[]>();
  for (const r of rows) byTest.set(r.test_id, [...(byTest.get(r.test_id) ?? []), r]);

  return (
    <FounderShell user={user} title="Testers & payouts" actions={<span className="text-[13px] text-mute">You pay testers directly. Alpha never holds your money.</span>}>
      <AutoRefresh seconds={20} />
      <section aria-label="Totals" className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-3.5">
        <div className="rounded-[18px] bg-ink p-4 text-white">
          <div className="text-[13px] text-white/70">You owe now</div>
          <div className="num text-[30px] font-extrabold text-amber">{eur(owed)}</div>
          <div className="text-[12.5px] text-white/70">{waiting} {waiting === 1 ? "tester" : "testers"} waiting · {owed} credits</div>
        </div>
        <div className="rounded-[18px] bg-white p-4 shadow-card">
          <div className="text-[13px] text-mute">Paid so far</div>
          <div className="num text-[30px] font-extrabold">{eur(paid)}</div>
          <div className="text-[12.5px] text-mute">PayPal, Revolut, bank or perk codes</div>
        </div>
        <div className="rounded-[18px] bg-white p-4 shadow-card">
          <div className="text-[13px] text-mute">Budget used</div>
          <div className="num text-[30px] font-extrabold">{used}<span className="text-[15px] font-semibold text-mute"> / {cap} cr</span></div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-page"><div className="h-full rounded-full bg-amber" style={{ width: `${cap ? Math.min(100, (used / cap) * 100) : 0}%` }} /></div>
        </div>
        <div className="rounded-[18px] bg-white p-4 shadow-card">
          <div className="text-[13px] text-mute">Per finished tester</div>
          <div className="num text-[30px] font-extrabold">{finished ? eur(Math.round(finishedCredits / finished)) : "—"}</div>
          <div className="text-[12.5px] text-mute">rewards only · €2 platform fee after your free first test</div>
        </div>
      </section>

      {slow && (() => {
        const per = maxPerTester([slow.step_sum], slow.feedback_pool, slow.first_finder_bonus, slow.offer_raise_pct);
        const h = Math.round((Date.now() - new Date(slow.published_at!).getTime()) / 3.6e6);
        return (
          <section aria-label="Raise offer" className="flex flex-wrap items-center gap-3 rounded-[18px] bg-amber-tint p-4">
            <span aria-hidden className="h-9 w-9 shrink-0 rounded-[10px] bg-amber" />
            <div className="min-w-0 flex-[1_1_300px]">
              <div className="font-bold text-amber-deep">{slow.title} is filling slowly: {slow.joined} of {slow.spots} in {h} h</div>
              <div className="text-[13px] text-amber-deep/80">Raising by 25% makes it {eur(Math.round(per * 1.25))} per tester. It applies to everyone, including testers already in progress.</div>
            </div>
            <RaiseOffer testId={slow.id} pct={25} label="Raise for everyone" />
          </section>
        );
      })()}

      {byTest.size === 0 ? (
        <Empty title="Nobody to pay yet">When testers reach verified steps, what you owe each of them shows up here.</Empty>
      ) : (
        [...byTest.entries()].map(([testId, list]) => (
          <Panel key={testId} pad={false}
            title={<Link href={`/f/tests/${testId}`} className="no-underline hover:text-cobalt">{list[0].test_title}</Link>}
            action={<div className="flex gap-3 text-[12px] text-mute"><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-amber" />Steps</span><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-cobalt" />Insight</span><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-amber-ink" />First finder</span></div>}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-[13.5px]">
                <thead><tr className="text-left text-[11px] font-bold uppercase tracking-[0.06em] text-mute">
                  <th className="px-5 py-2.5">Tester</th><th className="px-3 py-2.5">Level</th><th className="px-3 py-2.5">Credits earned</th><th className="px-3 py-2.5">Redeems as</th><th className="px-3 py-2.5">Pay to</th><th className="px-5 py-2.5">Status</th>
                </tr></thead>
                <tbody>
                  {list.map((r) => {
                    const lv = levelFor(r.reputation);
                    const tot = Math.max(1, r.steps + r.insight + r.ff);
                    const sub = r.session_status === "abandoned" ? `Dropped after step ${r.steps_done} of ${r.steps_total}` : r.session_status && r.session_status !== "done" ? `In progress · step ${r.steps_done} of ${r.steps_total}` : `Insight ${r.score ? Number(r.score).toFixed(1) : "—"}${r.first_finder ? " · first finder" : ""}`;
                    return (
                      <tr key={r.id} className="border-t border-page align-middle">
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-2.5">
                            <span aria-hidden className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-cobalt-tint text-[12px] font-extrabold text-cobalt">{r.tester_name.slice(0, 1).toUpperCase()}</span>
                            <div><div className="font-semibold">{r.tester_name}{r.is_sample && <SampleBadge className="ml-1.5" />}</div><div className="text-[12px] text-mute">{sub}</div></div>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-ink-2">Lv {lv.level} {lv.name}</td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2.5">
                            <div className="flex h-2 w-24 overflow-hidden rounded-full bg-page" aria-hidden>
                              <span className="bg-amber" style={{ width: `${(r.steps / tot) * 100}%` }} />
                              <span className="bg-cobalt" style={{ width: `${(r.insight / tot) * 100}%` }} />
                              <span className="bg-amber-ink" style={{ width: `${(r.ff / tot) * 100}%` }} />
                            </div>
                            <span className="num font-semibold" title={`Steps ${r.steps} · insight ${r.insight} · first finder ${r.ff}`}>{crEur(r.credits)}</span>
                          </div>
                        </td>
                        <td className="px-3 py-3">{r.method === "perk" ? r.perk_description || "Perk" : "Cash"}</td>
                        <td className="px-3 py-3"><PayTo payoutId={r.id} method={r.method} pref={r.pref?.[r.method] ?? null} /></td>
                        <td className="px-5 py-3">
                          <MarkPaid payoutId={r.id} paid={r.status === "paid"} />
                          {r.status === "owed" && r.reminded_at && <div className="mt-1 text-[11.5px] text-amber-ink">Reminded you {new Date(r.reminded_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</div>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>
        ))
      )}
      <p className="m-0 text-[12.5px] text-mute">Payout details are personal data: shown only while you owe a tester (and 30 days after paying), stored encrypted, never logged. Alpha never stores card numbers.</p>
    </FounderShell>
  );
}
