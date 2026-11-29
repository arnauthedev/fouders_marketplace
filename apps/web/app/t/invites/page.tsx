import Link from "next/link";
import { requirePageUser } from "@/lib/auth";
import { q, one } from "@/lib/db";
import { TesterShell } from "@/components/tester-shell";
import { Empty, Panel, timeAgo } from "@/components/ui";
import { budgetPlan } from "@/lib/engine/budget";
import { crEur } from "@/lib/credits";
import type { Spec } from "@/lib/engine/types";
import { InviteCard, PauseToggle, PilotCard } from "./invite-ui";

export const metadata = { title: "Your invites" };
export const dynamic = "force-dynamic";

type Row = { id: string; status: string; reason: string; deadline_at: string | null; session_id: string | null; test_id: string | null; spec: Spec; founder: string; invited_at: string | null; session_status: string | null };

export default async function InvitesPage() {
  const user = await requirePageUser("tester", "/t/invites");
  const [rows, pilots, ob, totals] = await Promise.all([
    q<Row>(
      `SELECT m.id, m.status, m.reason, m.deadline_at, m.session_id, m.test_id, br.spec, u.name AS founder, m.invited_at, s.status AS session_status
       FROM test_matches m JOIN test_briefs br ON br.id = m.brief_id JOIN users u ON u.id = br.founder_id LEFT JOIN sessions s ON s.id = m.session_id
       WHERE m.tester_id = $1 AND m.status <> 'shortlisted' ORDER BY m.invited_at DESC NULLS LAST LIMIT 50`, [user.id]),
    q<{ id: string; founder: string; product: string }>(
      `SELECT r.id, u.name AS founder, COALESCE(br.spec->'product'->>'name', 'their product') AS product FROM tester_ratings r JOIN test_matches m ON m.id = r.match_id
       JOIN test_briefs br ON br.id = m.brief_id JOIN users u ON u.id = r.founder_id WHERE r.tester_id = $1 AND r.pilot_status = 'offered' ORDER BY r.pilot_offered_at DESC`, [user.id]),
    one<{ status: string; paused: boolean }>("SELECT status, paused FROM tester_onboarding WHERE user_id = $1", [user.id]),
    one<{ pending: number; paid: number }>(
      `SELECT COALESCE(sum(credits) FILTER (WHERE status = 'owed'), 0)::int AS pending, COALESCE(sum(credits) FILTER (WHERE status <> 'owed'), 0)::int AS paid FROM payouts WHERE tester_id = $1`, [user.id]),
  ]);
  const now = Date.now();
  const open = rows.filter((r) => r.status === "invited" && (!r.deadline_at || new Date(r.deadline_at).getTime() > now));
  const active = rows.filter((r) => r.status === "accepted");
  const past = rows.filter((r) => !open.includes(r) && !active.includes(r));
  const info = (r: Row) => { const p = budgetPlan({ budget_eur: r.spec.budget.total_eur, reward_eur: r.spec.reward_eur, est_minutes: r.spec.est_minutes, desired_count: r.spec.tester_count }); return { minutes: p.est_minutes, credits: Math.round(p.reward_eur * 10) }; };

  return (
    <TesterShell user={user}>
      <div className="mx-auto flex max-w-[760px] flex-col gap-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><h1 className="m-0 text-[26px] font-extrabold tracking-tight">Your invites</h1><p className="m-0 mt-1 text-[14px] text-mute">Founders picked you because your profile fits their product.</p></div>
          {ob?.status === "active" && <PauseToggle paused={!!ob.paused} />}
        </div>

        {ob?.status !== "active" && (
          <Panel><p className="m-0 text-[14px]">You're not in the tester pool yet. <Link href="/join/flow" className="link font-semibold">Finish your profile</Link> to get invites.</p></Panel>
        )}
        {ob?.paused && <p role="status" className="m-0 rounded-xl bg-amber-tint px-4 py-2.5 text-[13.5px]">You're paused: no new invites until you turn this off.</p>}

        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-[16px] bg-white p-4 shadow-card"><div className="text-[12.5px] text-mute">Rewards pending (founder pays you)</div><div className="num text-[22px] font-extrabold text-amber-ink">{crEur(totals?.pending ?? 0)}</div></div>
          <div className="rounded-[16px] bg-white p-4 shadow-card"><div className="text-[12.5px] text-mute">Rewards received</div><div className="num text-[22px] font-extrabold text-green-ink">{crEur(totals?.paid ?? 0)}</div></div>
        </div>

        {pilots.map((p) => <PilotCard key={p.id} id={p.id} founder={p.founder} product={p.product} />)}

        <section aria-labelledby="open-h" className="flex flex-col gap-3">
          <h2 id="open-h" className="m-0 text-[16px] font-bold">New invitations</h2>
          {open.length === 0 ? <Empty title="No open invitations">When a founder's test fits you, it shows up here and we email you.</Empty> : open.map((r) => {
            const i = info(r);
            return <InviteCard key={r.id} id={r.id} product={r.spec.product.name} founder={r.founder} what={r.spec.product.what} why={r.reason} minutes={i.minutes} credits={i.credits} deadline={r.deadline_at} />;
          })}
        </section>

        {active.length > 0 && (
          <section aria-labelledby="act-h" className="flex flex-col gap-3">
            <h2 id="act-h" className="m-0 text-[16px] font-bold">In progress</h2>
            {active.map((r) => (
              <Panel key={r.id}>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1"><div className="font-bold">{r.spec.product.name}</div><div className="text-[13px] text-mute">Due {r.deadline_at ? new Date(r.deadline_at).toLocaleDateString("en", { month: "short", day: "numeric" }) : "soon"}</div></div>
                  <Link href={`/t/tests/${r.test_id}/live`} className="inline-flex h-10 items-center rounded-full bg-ink px-5 text-[14px] font-bold text-white no-underline">Continue test</Link>
                </div>
              </Panel>
            ))}
          </section>
        )}

        {past.length > 0 && (
          <section aria-labelledby="past-h" className="flex flex-col gap-2">
            <h2 id="past-h" className="m-0 text-[16px] font-bold">Past</h2>
            <ul className="m-0 list-none divide-y divide-line rounded-[18px] bg-white p-0 shadow-card">
              {past.map((r) => {
                const label = { completed: "Submitted, pending founder review", rated: "Reviewed", declined: "You declined", timed_out: "Expired" }[r.status] ?? r.status;
                return <li key={r.id} className="flex flex-wrap items-center gap-2 px-5 py-3 text-[14px]"><span className="font-semibold">{r.spec.product.name}</span><span className="text-mute">{r.invited_at ? timeAgo(r.invited_at) : ""}</span><span className="ml-auto text-[13px] text-ink-2">{label} · {info(r).credits} cr</span></li>;
              })}
            </ul>
          </section>
        )}
      </div>
    </TesterShell>
  );
}
