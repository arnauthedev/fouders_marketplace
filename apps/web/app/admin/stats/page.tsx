import { isAdmin } from "@/lib/admin";
import { q } from "@/lib/db";
import { Kpi, Panel } from "@/components/ui";
import { AdminLogin } from "../admin-login";

export const metadata = { title: "Onboarding stats", robots: { index: false } };
export const dynamic = "force-dynamic";

type Row = { source: string; signups: number; completed: number; active: number; waitlisted: number };

export default async function StatsPage() {
  if (!(await isAdmin())) return <AdminLogin />;
  const rows = await q<Row>(
    `SELECT source, count(*)::int AS signups, count(*) FILTER (WHERE step = 'done')::int AS completed,
            count(*) FILTER (WHERE status = 'active')::int AS active, count(*) FILTER (WHERE status = 'waitlisted')::int AS waitlisted
     FROM tester_onboarding WHERE NOT is_sample GROUP BY source ORDER BY signups DESC, source`,
  );
  const t = rows.reduce((a, r) => ({ signups: a.signups + r.signups, completed: a.completed + r.completed, active: a.active + r.active, waitlisted: a.waitlisted + r.waitlisted }), { signups: 0, completed: 0, active: 0, waitlisted: 0 });
  const [o] = await q<{ found: number; emailed: number; joined: number }>(
    `SELECT count(*)::int AS found, count(*) FILTER (WHERE status IN ('emailed','reminded','joined'))::int AS emailed, count(*) FILTER (WHERE status = 'joined')::int AS joined FROM sourcing_candidates`);
  return (
    <div className="min-h-dvh bg-page px-4 py-6">
      <div className="mx-auto flex max-w-[900px] flex-col gap-5">
        <header className="flex items-center justify-between"><h1 className="m-0 text-[24px] font-extrabold tracking-tight">Onboarding by source</h1><nav className="flex gap-4 text-[14px] font-semibold"><a href="/admin/sourcing" className="link">Sourcing</a><a href="/admin/engine" className="link">Engine</a></nav></header>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Kpi label="Signups" value={t.signups} />
          <Kpi label="Completed onboarding" value={t.completed} tone="cobalt" />
          <Kpi label="Active testers" value={t.active} tone="green" />
          <Kpi label="Waitlisted" value={t.waitlisted} tone="amber" />
        </div>
        <Panel title="Per source (sample data excluded)">
          <table className="w-full border-collapse text-left text-[14px]">
            <thead><tr className="border-b border-line text-mute"><th className="py-2">Source</th><th>Signups</th><th>Completed</th><th>Active</th><th>Waitlisted</th></tr></thead>
            <tbody>
              {rows.map((r) => (<tr key={r.source} className="border-b border-line"><td className="py-2 font-semibold">{r.source}</td><td className="num">{r.signups}</td><td className="num">{r.completed}</td><td className="num">{r.active}</td><td className="num">{r.waitlisted}</td></tr>))}
              {!rows.length && <tr><td className="py-3 text-mute" colSpan={5}>No signups yet. Share links like /join?src=linkedin</td></tr>}
            </tbody>
          </table>
        </Panel>
        <Panel title="Outbound sourcing"><div className="text-[14px]"><b className="num">{o?.found ?? 0}</b> found · <b className="num">{o?.emailed ?? 0}</b> emailed · <b className="num">{o?.joined ?? 0}</b> joined</div></Panel>
      </div>
    </div>
  );
}
