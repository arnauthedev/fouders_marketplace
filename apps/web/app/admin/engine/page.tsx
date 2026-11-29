import { isAdmin } from "@/lib/admin";
import { q } from "@/lib/db";
import { AdminLogin } from "../admin-login";

export const metadata = { title: "Engine runs", robots: { index: false } };
export const dynamic = "force-dynamic";

type Result = { tester_id: string; name?: string; role?: string; score?: number; parts?: Record<string, number>; reason?: string; risk?: string; picked?: string; slot?: string; excluded?: string };
type Run = { id: string; kind: string; created_at: string; stats: Record<string, any>; results: Result[]; product: string; sample: boolean };

export default async function EnginePage() {
  if (!(await isAdmin())) return <AdminLogin />;
  const runs = await q<Run>(
    `SELECT r.id, r.kind, r.created_at, r.stats, r.results, COALESCE(b.spec->'product'->>'name', '') AS product, b.is_sample AS sample
     FROM engine_runs r JOIN test_briefs b ON b.id = r.brief_id ORDER BY r.created_at DESC LIMIT 30`);
  return (
    <div className="min-h-dvh bg-page px-4 py-6">
      <div className="mx-auto flex max-w-[1000px] flex-col gap-4">
        <header className="flex items-center justify-between"><h1 className="m-0 text-[24px] font-extrabold tracking-tight">Engine runs</h1><nav className="flex gap-4 text-[14px] font-semibold"><a className="link" href="/admin/sourcing">Sourcing</a><a className="link" href="/admin/stats">Stats</a></nav></header>
        {runs.length === 0 && <p className="text-[14px] text-mute">No runs yet.</p>}
        {runs.map((r) => (
          <details key={r.id} className="rounded-[18px] bg-white p-5 shadow-card">
            <summary className="cursor-pointer text-[14px]"><b>{r.product || "Untitled"}</b> · {r.kind} · {new Date(r.created_at).toLocaleString()}{r.sample ? " · sample" : ""} · pool {r.stats.pool ?? "-"}, passed {r.stats.passed ?? r.stats.invited ?? "-"}{r.stats.rerank ? `, rerank: ${r.stats.rerank}` : ""}{r.stats.embeddingFallbacks ? `, ${r.stats.embeddingFallbacks} embedding fallbacks` : ""}</summary>
            <div className="mt-3 text-[13px] text-mute">Excluded: {Object.entries(r.stats.excludedByReason ?? {}).map(([k, v]) => `${v}× ${k}`).join(", ") || "none"}</div>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left text-[13px]">
                <thead><tr className="border-b border-line text-mute"><th className="py-1.5">Tester</th><th>Score</th><th>Parts (sem/beh/qual/avail/resp)</th><th>Result</th><th>Why / flag</th></tr></thead>
                <tbody>
                  {r.results.map((x) => (
                    <tr key={x.tester_id} className="border-b border-line align-top">
                      <td className="py-1.5">{x.name} <span className="text-mute">{x.role}</span></td>
                      <td className="num font-semibold">{x.score ?? "-"}</td>
                      <td className="num text-mute">{x.parts ? ["semantic", "behaviour", "quality", "availability", "responsiveness"].map((k) => Math.round((x.parts![k] ?? 0) * 100)).join(" / ") : ""}</td>
                      <td>{x.excluded ? <span className="text-rose-ink">excluded: {x.excluded}</span> : `${x.picked}${x.slot ? ` (${x.slot})` : ""}`}</td>
                      <td className="max-w-[340px]">{x.reason}{x.risk ? <b className="text-amber-ink"> ⚠ {x.risk}</b> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}
