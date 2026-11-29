import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePageUser } from "@/lib/auth";
import { FounderShell } from "@/components/founder-shell";
import { Panel, SampleBadge, Empty } from "@/components/ui";
import { one, q } from "@/lib/db";
import { isUuid } from "@/lib/http";
import { sessionTotals } from "@/lib/session-core";
import { crEur, RULES, type Rubric } from "@/lib/credits";
import { sessionStatus } from "../../_founder/session-table";
import { Replay, type Marker } from "./replay";
import { ScoreAdjust, ReviewCredits } from "./controls";

export const metadata = { title: "Session" };

type S = {
  id: string; test_id: string; tester_id: string; status: string; country: string; is_sample: boolean; started_at: string; live_at: string | null; finished_at: string | null;
  recording_key: string | null; recording_deleted: boolean; transcript: { t: number; text: string }[]; analysis: { struggles?: { t: number; label: string; severity?: number; step?: number }[]; summary?: string; steps?: { step?: number; ord?: number; t?: number; verified?: boolean; evidence?: string }[] };
  analysis_status: string; founder_review: string; founder_note: string; join_option: string; test_title: string; feedback_pool: number; name: string; city: string; level: number;
};

export default async function SessionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ t?: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const user = await requirePageUser("founder", `/f/sessions/${id}`);
  const s = await one<S>(
    `SELECT s.*, t.title AS test_title, t.feedback_pool, u.name, COALESCE(tp.city, '') AS city, COALESCE(tp.level, 1) AS level
     FROM sessions s JOIN tests t ON t.id = s.test_id JOIN users u ON u.id = s.tester_id LEFT JOIN tester_profiles tp ON tp.user_id = s.tester_id
     WHERE s.id = $1 AND t.founder_id = $2`,
    [id, user.id],
  );
  if (!s) notFound();
  const [steps, fb, totals, payout] = await Promise.all([
    q<{ id: string; ord: number; label: string; credits: number; verification: string; sdk_event: string | null; status: string | null; verified_by: string | null; evidence: Record<string, unknown> | null; earned: number | null; verified_at: string | null; claimed_at: string | null }>(
      `SELECT st.id, st.ord, st.label, st.credits, st.verification, st.sdk_event, sc.status, sc.verified_by, sc.evidence, sc.credits AS earned, sc.verified_at, sc.claimed_at
       FROM steps st LEFT JOIN step_completions sc ON sc.step_id = st.id AND sc.session_id = $1 WHERE st.test_id = $2 ORDER BY st.ord`,
      [id, s.test_id],
    ),
    one<{ id: string; text: string; voice_transcript: { role: string; text: string }[]; rubric: Partial<Rubric>; reasons: Record<string, string>; score: string; credits: number; first_finder: boolean; first_finder_credits: number; founder_adjustment: string; adjustment_reason: string; ai_text_flag: boolean }>(
      "SELECT id, text, voice_transcript, rubric, reasons, score::text, credits, first_finder, first_finder_credits, founder_adjustment::text, adjustment_reason, ai_text_flag FROM feedback WHERE session_id = $1",
      [id],
    ),
    sessionTotals(id),
    one<{ id: string; status: string; credits: number }>("SELECT id, status, credits FROM payouts WHERE test_id = $1 AND tester_id = $2", [s.test_id, s.tester_id]),
  ]);
  const { t } = await searchParams;
  const startAt = t && /^\d{1,6}$/.test(t) ? Number(t) : 0;
  const hasRecording = !!s.recording_key && !s.recording_deleted;
  const struggles = (s.analysis?.struggles ?? []).filter((x) => typeof x.t === "number");
  const stepMarks: Marker[] = steps
    .map((st) => {
      const ev = st.evidence ?? {};
      const at = typeof ev.t === "number" ? ev.t : typeof ev.claimed_t === "number" ? ev.claimed_t : null;
      return at === null ? null : { t: at as number, label: `${st.ord} · ${st.label}`, kind: "step" as const, n: st.ord };
    })
    .filter((m): m is NonNullable<typeof m> => !!m);
  const strugMarks: Marker[] = struggles.map((x) => ({ t: x.t, label: x.label, kind: "struggle" as const }));
  const done = steps.filter((x) => x.status === "verified").length;
  const mins = s.live_at ? Math.round(((s.finished_at ? new Date(s.finished_at) : new Date()).getTime() - new Date(s.live_at).getTime()) / 60000) : 0;
  const score = fb ? Math.max(0, Math.min(10, Number(fb.score) + Number(fb.founder_adjustment))) : null;
  const st = sessionStatus({ status: s.status, payout_status: payout?.status ?? null, credits: totals.total, founder_review: s.founder_review });

  return (
    <FounderShell
      user={user}
      title={<span className="flex flex-wrap items-center gap-2"><Link href={`/f/sessions?test=${s.test_id}`} className="text-[15px] font-semibold text-mute no-underline hover:text-ink">Sessions</Link><span className="text-faint">/</span>{s.name}{s.is_sample && <SampleBadge />}</span>}
      actions={
        <>
          {score !== null && <span className="num rounded-full bg-cobalt-tint px-3 py-1.5 text-[13px] font-bold text-cobalt">Insight {score.toFixed(1)}</span>}
          {fb?.first_finder && <span className="rounded-full bg-amber-tint px-3 py-1.5 text-[13px] font-bold text-amber-deep">First finder</span>}
          <span className="num rounded-full bg-amber-tint px-3 py-1.5 text-[13px] font-bold text-amber-deep">{crEur(totals.total)}</span>
          {payout && payout.status === "owed" && totals.total > 0 && <Link href="/f/payouts" className="inline-flex h-[38px] items-center rounded-[11px] bg-ink px-3.5 text-[13px] font-bold text-white no-underline">Mark as paid</Link>}
        </>
      }
    >
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-mute">
        <span>{s.test_title}</span>
        <span className="num">{done}/{steps.length} steps</span>
        {mins > 0 && <span className="num">{mins > 360 ? `${Math.round(mins / 1440) || 1} d` : `${mins} min`}</span>}
        <span>{s.join_option === "web" ? "Web" : s.join_option}{s.city ? `, ${s.city}` : ""}{s.country ? ` (${s.country})` : ""}</span>
        <span className={`font-semibold ${st.cls}`}>{st.label}</span>
      </div>

      <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1.6fr)_minmax(320px,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <Panel title="Replay" action={<span className="text-[12px] text-mute">{s.analysis_status === "done" ? "Checked by Gemini" : s.analysis_status === "running" || s.analysis_status === "pending" ? "Gemini is checking the recording…" : ""}</span>}>
            {hasRecording ? (
              <Replay sessionId={id} startAt={startAt} markers={[...stepMarks, ...strugMarks]} transcript={s.transcript ?? []} />
            ) : (
              <Empty title={s.recording_deleted ? "The tester deleted this recording" : "No recording"}>
                {s.recording_deleted ? "Their steps, transcript and feedback stay; the video is gone." : "This session has no screen recording (SDK-verified or not started)."}
                {startAt > 0 && <div className="mt-1">Moment at {Math.floor(startAt / 60)}:{String(startAt % 60).padStart(2, "0")} — see the transcript.</div>}
              </Empty>
            )}
            {s.analysis?.summary && <p className="mb-0 mt-3 rounded-xl bg-cobalt-tint p-3 text-[13px] leading-relaxed">{s.analysis.summary}</p>}
          </Panel>

          <Panel title="Step verification" action={<span className="text-[12px] text-mute">Recording checked by Gemini · events from your SDK</span>} pad={false}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-[13.5px]">
                <thead><tr className="text-left text-[11px] font-bold uppercase tracking-[0.06em] text-mute"><th className="px-5 py-2.5">Step</th><th className="px-3 py-2.5">At</th><th className="px-3 py-2.5">Verified by</th><th className="px-3 py-2.5">Evidence</th><th className="px-5 py-2.5 text-right">Credits</th></tr></thead>
                <tbody>
                  {steps.map((x) => {
                    const ev = x.evidence ?? {};
                    const at = typeof ev.t === "number" ? ev.t : typeof ev.claimed_t === "number" ? ev.claimed_t : null;
                    const by = x.verified_by === "sdk" ? "SDK event" : x.verified_by === "gemini_video" ? "Recording · Gemini" : x.verified_by === "founder" ? "You" : x.verified_by === "screenshot" ? "Screenshot" : x.status === "claimed" ? "Waiting for check" : "—";
                    const evText = String(ev.note ?? ev.evidence ?? (x.verified_by === "sdk" ? x.sdk_event ?? "" : "")).slice(0, 120);
                    return (
                      <tr key={x.id} className="border-t border-page">
                        <td className="px-5 py-2.5 font-medium">{x.ord}. {x.label}</td>
                        <td className="num px-3 py-2.5 text-ink-2">{at !== null ? <Link className="link" href={`?t=${Math.floor(at as number)}`}>{Math.floor((at as number) / 60)}:{String(Math.floor(at as number) % 60).padStart(2, "0")}</Link> : "—"}</td>
                        <td className={`px-3 py-2.5 ${x.status === "verified" ? "text-green-ink" : x.status === "rejected" ? "text-rose-ink" : "text-mute"}`}>{x.status === "rejected" ? "Not confirmed" : by}</td>
                        <td className="max-w-[260px] truncate px-3 py-2.5 font-mono text-[12px] text-ink-2" title={evText}>{evText || "—"}</td>
                        <td className="num px-5 py-2.5 text-right font-semibold text-amber-ink">{x.status === "verified" ? `+${x.earned ?? x.credits}` : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>

          {fb && (fb.text || fb.voice_transcript?.length > 0) && (
            <Panel title="Feedback">
              {fb.text && <p className="mt-0 whitespace-pre-wrap text-[14px] leading-relaxed">{fb.text}</p>}
              {fb.voice_transcript?.length > 0 && (
                <ol className="m-0 flex list-none flex-col gap-1.5 p-0 text-[13.5px]">
                  {fb.voice_transcript.map((l, i) => <li key={i} className={l.role === "ai" ? "text-mute" : ""}><span className="font-semibold">{l.role === "ai" ? "Interviewer" : s.name}:</span> {l.text}</li>)}
                </ol>
              )}
              {fb.ai_text_flag && <p className="mb-0 mt-2 text-[12.5px] text-rose-ink">Flag: this text looks AI-written or copy-pasted, which lowers the score.</p>}
            </Panel>
          )}
        </div>

        <aside className="flex min-w-0 flex-col gap-4">
          <Panel title="Think-aloud" action={<span className="text-[12px] text-mute">Gradium transcription</span>}>
            {s.transcript?.length ? (
              <ol className="m-0 flex max-h-[420px] list-none flex-col gap-1 overflow-y-auto p-0">
                {s.transcript.map((l, i) => {
                  const strug = struggles.find((x) => Math.abs(x.t - l.t) <= 2.5);
                  return (
                    <li key={i} className={`grid grid-cols-[44px_1fr] gap-2 rounded-lg px-2 py-1.5 text-[13px] ${startAt && Math.abs(l.t - startAt) <= 3 ? "bg-cobalt-tint" : ""}`}>
                      <Link href={`?t=${Math.floor(l.t)}`} className="num text-[12px] text-mute no-underline hover:text-cobalt">{Math.floor(l.t / 60)}:{String(Math.floor(l.t) % 60).padStart(2, "0")}</Link>
                      <span>{l.text}{strug && <span className="ml-1.5 text-[11.5px] font-semibold text-rose-ink">Struggle · {strug.label}</span>}</span>
                    </li>
                  );
                })}
              </ol>
            ) : <Empty title="No transcript">The tester didn't speak, or transcription is still running.</Empty>}
          </Panel>

          <Panel title="Feedback score">
            {fb ? (
              <ScoreAdjust feedbackId={fb.id} aiScore={Number(fb.score)} adjustment={Number(fb.founder_adjustment)} reason={fb.adjustment_reason} locked={payout?.status === "paid"} testerName={s.name}
                rubric={RULES.map((r) => ({ key: r.key, label: r.label, hint: r.hint, v: Number(fb.rubric?.[r.key] ?? 0), why: fb.reasons?.[r.key] ?? "" }))} />
            ) : <Empty title="No feedback yet">The insight score appears once the tester finishes the interview.</Empty>}
          </Panel>

          <Panel title="Credits">
            <dl className="m-0 grid grid-cols-[1fr_auto] gap-y-1.5 text-[13.5px]">
              <dt className="text-mute">Steps reached</dt><dd className="num m-0 text-right">{crEur(totals.steps)}</dd>
              {totals.pending > 0 && <><dt className="text-mute">Waiting for verification</dt><dd className="num m-0 text-right text-mute">{totals.pending} cr</dd></>}
              <dt className="text-mute">Feedback (insight)</dt><dd className="num m-0 text-right">{crEur(totals.feedback)}</dd>
              <dt className="text-mute">First-finder bonus</dt><dd className="num m-0 text-right">{crEur(totals.firstFinder)}</dd>
              <dt className="border-t border-line pt-1.5 font-bold">Total</dt><dd className="num m-0 border-t border-line pt-1.5 text-right font-bold text-amber-ink">{crEur(totals.total)}</dd>
            </dl>
            <ReviewCredits sessionId={id} review={s.founder_review} note={s.founder_note} paid={payout?.status === "paid"} />
          </Panel>
        </aside>
      </div>
    </FounderShell>
  );
}
