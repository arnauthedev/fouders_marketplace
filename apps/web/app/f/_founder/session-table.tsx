import Link from "next/link";
import type { SessionListRow } from "@/lib/founder-queries";
import { SampleBadge, fmtDuration, Empty } from "@/components/ui";
import { crEur } from "@/lib/credits";

export function sessionStatus(r: Pick<SessionListRow, "status" | "payout_status" | "credits" | "founder_review">): { label: string; cls: string } {
  if (r.founder_review === "disputed") return { label: "Disputed", cls: "text-rose-ink" };
  if (r.status === "done") return r.payout_status === "paid" ? { label: "Paid", cls: "text-green-ink" } : r.credits > 0 ? { label: "Unpaid", cls: "text-amber-ink" } : { label: "Done", cls: "text-ink-2" };
  if (r.status === "abandoned") return { label: "Dropped", cls: "text-mute" };
  if (r.status === "feedback") return { label: "Giving feedback", cls: "text-cobalt" };
  if (r.status === "live") return { label: "In progress", cls: "text-cobalt" };
  return { label: "Joined", cls: "text-mute" };
}

export function SessionTable({ rows, stepsTotal, compact = false, showTest = false }: { rows: SessionListRow[]; stepsTotal?: number; compact?: boolean; showTest?: boolean }) {
  if (!rows.length) return <div className="px-5 pb-5"><Empty title="No sessions yet">When testers join, each session shows up here with its recording and score.</Empty></div>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] border-collapse text-[13.5px]">
        <thead>
          <tr className="text-left text-[11px] font-bold uppercase tracking-[0.06em] text-mute">
            <th className="px-5 py-2.5 font-bold">Tester</th>
            {showTest && <th className="px-3 py-2.5 font-bold">Test</th>}
            <th className="px-3 py-2.5 font-bold">Steps</th>
            <th className="px-3 py-2.5 font-bold">Time</th>
            <th className="px-3 py-2.5 font-bold">Insight</th>
            <th className="px-3 py-2.5 font-bold">Credits</th>
            <th className="px-5 py-2.5 font-bold">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const st = sessionStatus(r);
            const secs = r.live_at ? ((r.finished_at ? new Date(r.finished_at) : new Date()).getTime() - new Date(r.live_at).getTime()) / 1000 : 0;
            return (
              <tr key={r.id} className="border-t border-page hover:bg-subtle">
                <td className="px-5 py-2.5">
                  <Link href={`/f/sessions/${r.id}`} className="font-semibold no-underline hover:text-cobalt">{r.name || "Tester"}</Link>
                  {r.is_sample && <SampleBadge className="ml-2" />}
                  {!compact && r.country && <span className="ml-2 text-[12px] text-mute">{r.country}</span>}
                </td>
                {showTest && <td className="max-w-[200px] truncate px-3 py-2.5 text-ink-2">{r.test_title}</td>}
                <td className="num px-3 py-2.5">{r.steps_done}{stepsTotal ? `/${stepsTotal}` : ""}</td>
                <td className="num px-3 py-2.5 text-ink-2">{secs <= 0 ? "—" : secs > 6 * 3600 ? `${Math.max(1, Math.round(secs / 86400))} d` : fmtDuration(secs)}</td>
                <td className="num px-3 py-2.5 font-semibold text-cobalt">{r.score ? Number(r.score).toFixed(1) : "—"}</td>
                <td className="num px-3 py-2.5 text-amber-ink">{compact ? r.credits : crEur(r.credits)}</td>
                <td className={`px-5 py-2.5 font-semibold ${st.cls}`}>{st.label}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
