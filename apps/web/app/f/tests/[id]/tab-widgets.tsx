"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button, Spinner } from "@heroui/react";
import { InlineClip } from "../../_founder/clip";
import { FunnelViz, GeoMap, HeatmapViz, MeterList, ColumnChart, type FunnelStage, type GeoRow } from "../../_founder/viz";
import { sessionStatus } from "../../_founder/session-table";
import type { SessionListRow } from "@/lib/founder-queries";

const fmtDur = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : s >= 60 ? `${Math.round(s / 60)} min` : `${Math.round(s)} s`);

// ---------------------------------------------------------------- AI tab: ranked issues with the clip in place
export type IssueItem = {
  id: string; title: string; severity: number; count: number; quote: string | null; first_finder_name: string | null; public_known: boolean;
  suggested_fix: string; is_sample: boolean; moment: { session_id: string; t: number; label: string } | null;
};
const SEV = ["", "Minor", "Moderate", "Major", "Blocker"];

export function IssueList({ items, testers }: { items: IssueItem[]; testers: number }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ol className="m-0 flex list-none flex-col gap-2 p-0">
      {items.map((i, n) => (
        <li key={i.id} className="rounded-[14px] border border-line p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="num inline-flex h-6 w-6 items-center justify-center rounded-full bg-page text-[12px] font-bold">{n + 1}</span>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${i.severity >= 3 ? "bg-rose-tint text-rose-ink" : "bg-page text-ink-2"}`}>{SEV[i.severity]}</span>
            <span className="font-semibold">{i.title}</span>
            <span className="text-[12px] text-mute">· {i.count} of {testers} {testers === 1 ? "tester" : "testers"}</span>
            {i.public_known && <span className="text-[11.5px] text-mute">· already public</span>}
            {i.is_sample && <span className="rounded-full bg-page px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-mute">Sample</span>}
            <span className="flex-1" />
            {i.moment && (
              <Button size="sm" variant={open === i.id ? "primary" : "outline"} onPress={() => setOpen(open === i.id ? null : i.id)}>
                {open === i.id ? "Hide clip" : "▶ Watch the moment"}
              </Button>
            )}
          </div>
          {i.quote && <p className="mb-0 mt-1.5 text-[13px] text-ink-2">“{i.quote}”</p>}
          <div className="mt-1.5 flex flex-wrap gap-x-3 text-[12px] text-mute">
            {i.first_finder_name && <span>First found by {i.first_finder_name}</span>}
            {i.suggested_fix && <span>Fix: {i.suggested_fix.slice(0, 160)}</span>}
          </div>
          {open === i.id && i.moment && (
            <div className="mt-3 max-w-[720px]"><InlineClip sessionId={i.moment.session_id} t={i.moment.t} label={i.moment.label || i.title} autoPlay /></div>
          )}
        </li>
      ))}
    </ol>
  );
}

// ---------------------------------------------------------------- Sessions tab: list + player side by side
export type SessionItem = SessionListRow & { has_rec: boolean; struggles: { t: number; label: string; severity: number }[]; summary: string | null };

export function SessionsBrowser({ rows, stepsTotal, initial }: { rows: SessionItem[]; stepsTotal: number; initial?: string }) {
  const first = rows.find((r) => r.id === initial) ?? rows.find((r) => r.has_rec) ?? rows[0];
  const [sel, setSel] = useState(first?.id ?? null);
  const [filter, setFilter] = useState<"all" | "rec" | "stuck" | "unpaid">("all");
  const s = rows.find((r) => r.id === sel) ?? null;
  const shown = rows.filter((r) => filter === "all" || (filter === "rec" ? r.has_rec : filter === "stuck" ? r.struggles.length > 0 : sessionStatus(r).label === "Unpaid"));
  const secs = (r: SessionItem) => (r.live_at ? ((r.finished_at ? new Date(r.finished_at) : new Date()).getTime() - new Date(r.live_at).getTime()) / 1000 : 0);
  return (
    <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <section aria-label="Sessions" className="rounded-[18px] bg-white shadow-card">
        <div className="flex flex-wrap items-center gap-1.5 px-4 pb-2 pt-4">
          {([["all", `All ${rows.length}`], ["rec", `With recording ${rows.filter((r) => r.has_rec).length}`], ["stuck", `Got stuck ${rows.filter((r) => r.struggles.length).length}`], ["unpaid", "Unpaid"]] as const).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}
              className={`h-8 rounded-lg px-3 text-[12.5px] font-semibold ${filter === k ? "bg-ink text-white" : "bg-page text-ink-2 hover:bg-line"}`}>{label}</button>
          ))}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] border-collapse text-[13.5px]">
            <thead>
              <tr className="text-left text-[11px] font-bold uppercase tracking-[0.06em] text-mute">
                <th className="px-4 py-2 font-bold">Tester</th><th className="px-2 py-2 font-bold">Steps</th><th className="px-2 py-2 font-bold">Time</th>
                <th className="px-2 py-2 font-bold">Insight</th><th className="px-2 py-2 font-bold">Stuck</th><th className="px-4 py-2 font-bold">Status</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const st = sessionStatus(r);
                const t = secs(r);
                return (
                  <tr key={r.id} aria-selected={r.id === sel} onClick={() => setSel(r.id)}
                    className={`cursor-pointer border-t border-page ${r.id === sel ? "bg-cobalt-tint" : "hover:bg-subtle"}`}>
                    <td className="px-4 py-2.5">
                      <button type="button" onClick={() => setSel(r.id)} className="text-left font-semibold hover:text-cobalt">
                        {r.has_rec ? <span aria-label="has recording" className="mr-1.5 text-cobalt">▶</span> : <span className="mr-1.5 text-faint" aria-hidden>·</span>}{r.name || "Tester"}
                      </button>
                      {r.country && <span className="ml-2 text-[12px] text-mute">{r.country}</span>}
                    </td>
                    <td className="num px-2 py-2.5">{r.steps_done}/{stepsTotal}</td>
                    <td className="num px-2 py-2.5 text-ink-2">{t <= 0 ? "—" : t > 6 * 3600 ? `${Math.max(1, Math.round(t / 86400))} d` : fmtDur(t)}</td>
                    <td className="num px-2 py-2.5 font-semibold text-cobalt">{r.score ? Number(r.score).toFixed(1) : "—"}</td>
                    <td className="num px-2 py-2.5 text-rose-ink">{r.struggles.length || ""}</td>
                    <td className={`px-4 py-2.5 font-semibold ${st.cls}`}>{st.label}</td>
                  </tr>
                );
              })}
              {!shown.length && <tr><td colSpan={6} className="px-4 py-6 text-center text-[13px] text-mute">No sessions match this filter.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <section aria-label="Selected session" className="self-start rounded-[18px] bg-white p-4 shadow-card xl:sticky xl:top-4">
        {s ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-baseline gap-2">
              <h2 className="m-0 text-[16px] font-bold">{s.name || "Tester"}</h2>
              <span className={`text-[12.5px] font-semibold ${sessionStatus(s).cls}`}>{sessionStatus(s).label}</span>
              <span className="text-[12.5px] text-mute">· {s.steps_done}/{stepsTotal} steps{s.score ? ` · insight ${Number(s.score).toFixed(1)}` : ""}</span>
            </div>
            {s.has_rec ? (
              <InlineClip sessionId={s.id} t={s.struggles[0]?.t ?? 0} label={s.struggles[0]?.label}
                chapters={s.struggles.map((m) => ({ t: m.t, label: m.label, tone: "rose" as const }))} />
            ) : (
              <div className="flex aspect-video flex-col items-center justify-center gap-1 rounded-[14px] bg-page px-6 text-center text-[13px] text-mute">
                <span className="font-semibold text-ink-2">No recording for this session</span>
                <span>{s.status === "live" || s.status === "joined" ? "The tester is still testing." : "Recorded with screenshots, or the tester deleted it."}</span>
              </div>
            )}
            {s.summary && <p className="m-0 text-[13px] text-ink-2">{s.summary}</p>}
            {!s.has_rec && s.struggles.length > 0 && (
              <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[12.5px] text-rose-ink">{s.struggles.map((m, i) => <li key={i}>{fmtDur(m.t)} · {m.label}</li>)}</ul>
            )}
            {!s.has_rec && <Link className="link text-[12.5px] font-semibold" href={`/f/sessions/${s.id}`}>Open the full session →</Link>}
          </div>
        ) : <p className="m-0 text-[13px] text-mute">No sessions yet. When testers join, pick one here to watch it.</p>}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- Ask tab: chat that answers with text and a chart
export type AskChart =
  | { kind: "funnel"; title: string; stages: FunnelStage[] }
  | { kind: "map"; title: string; rows: GeoRow[]; metric?: "testers" | "insight" }
  | { kind: "heatmap"; title: string; grid: number[][] }
  | { kind: "bars"; title: string; items: { label: string; n: number }[]; total: number; unit: string }
  | { kind: "columns"; title: string; items: { label: string; n: number }[]; unit: string };
type Msg = { role: "user" | "assistant"; text: string; chart?: AskChart | null; error?: boolean };

const SUGGEST = [
  "Where do testers drop off, and why?",
  "Which countries give the best feedback?",
  "Would they pay for this? Quote them.",
  "When are testers most active?",
  "What do mobile testers struggle with?",
  "How good is the feedback overall?",
];

export function ChartView({ chart }: { chart: AskChart }) {
  return (
    <div className="mt-3 rounded-[14px] border border-line bg-white p-3">
      <div className="mb-2 text-[12.5px] font-bold">{chart.title}</div>
      {chart.kind === "funnel" && <FunnelViz stages={chart.stages} />}
      {chart.kind === "map" && <GeoMap rows={chart.rows} metric={chart.metric} />}
      {chart.kind === "heatmap" && <HeatmapViz grid={chart.grid} />}
      {chart.kind === "bars" && <MeterList items={chart.items} total={chart.total} unit={chart.unit} />}
      {chart.kind === "columns" && <ColumnChart items={chart.items} unit={chart.unit} />}
    </div>
  );
}

export function AskChat({ testId }: { testId: string }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs, busy]);

  async function ask(question: string) {
    const qn = question.trim();
    if (qn.length < 3 || busy) return;
    const history = msgs.filter((m) => !m.error).slice(-6).map((m) => ({ role: m.role, text: m.text.slice(0, 600) }));
    setMsgs((m) => [...m, { role: "user", text: qn }]);
    setText(""); setBusy(true);
    try {
      const r = await fetch(`/api/f/tests/${testId}/ask`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: qn, history }) });
      const j = await r.json().catch(() => ({}));
      setMsgs((m) => [...m, r.ok ? { role: "assistant", text: j.answer, chart: j.chart ?? null } : { role: "assistant", text: j.error ?? "Couldn't answer right now. Try again.", error: true }]);
    } catch {
      setMsgs((m) => [...m, { role: "assistant", text: "Network error. Try again.", error: true }]);
    } finally { setBusy(false); }
  }

  return (
    <section aria-label="Ask your results" className="mx-auto flex w-full max-w-[860px] flex-col gap-4">
      {msgs.length === 0 && (
        <div className="rounded-[18px] bg-white p-6 text-center shadow-card">
          <h2 className="m-0 text-[20px] font-extrabold">Ask anything about this test</h2>
          <p className="mx-auto mb-4 mt-1 max-w-[520px] text-[13.5px] text-mute">Answers come only from this test’s sessions, recordings, think-aloud transcripts and feedback. When a chart helps, it is drawn from the real numbers.</p>
          <div className="flex flex-wrap justify-center gap-2">
            {SUGGEST.map((s) => <button key={s} type="button" onClick={() => ask(s)} className="rounded-full border border-line bg-subtle px-3 py-1.5 text-[13px] text-ink-2 hover:border-ink hover:bg-white">{s}</button>)}
          </div>
        </div>
      )}
      <ol className="m-0 flex list-none flex-col gap-3 p-0" aria-live="polite">
        {msgs.map((m, i) => (
          <li key={i} className={m.role === "user" ? "flex justify-end" : ""}>
            {m.role === "user" ? (
              <div className="max-w-[80%] rounded-[16px] rounded-br-[6px] bg-ink px-4 py-2.5 text-[14px] text-white">{m.text}</div>
            ) : (
              <div className={`rounded-[16px] rounded-bl-[6px] p-4 shadow-card ${m.error ? "bg-rose-tint text-rose-ink" : "bg-white"}`}>
                <div className="whitespace-pre-wrap text-[14px] leading-relaxed">{m.text}</div>
                {m.chart && <ChartView chart={m.chart} />}
              </div>
            )}
          </li>
        ))}
        {busy && <li className="flex items-center gap-2 text-[13px] text-mute"><Spinner size="sm" /> Reading sessions and feedback…</li>}
      </ol>
      <div ref={end} />
      <form className="sticky bottom-3 flex items-end gap-2 rounded-[18px] bg-white p-2 shadow-card" onSubmit={(e) => { e.preventDefault(); ask(text); }}>
        <label htmlFor="ask-input" className="sr-only">Your question</label>
        <textarea id="ask-input" rows={1} value={text} maxLength={400} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(text); } }}
          placeholder={msgs.length ? "Ask a follow-up…" : "e.g. Where did people get stuck on import?"}
          className="max-h-40 min-h-11 flex-1 resize-none rounded-xl bg-subtle px-3 py-2.5 text-[14px] outline-none focus:bg-page" />
        <Button type="submit" isPending={busy} isDisabled={text.trim().length < 3}>Ask</Button>
      </form>
    </section>
  );
}
