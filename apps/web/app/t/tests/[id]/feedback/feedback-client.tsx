"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button, Tabs, TextArea } from "@heroui/react";
import { crEur, RULES } from "@/lib/credits";
import type { LiveState } from "@/lib/live-api";
import { startPcm, wsUrl, type MicPipe } from "../live/pcm";

type Turn = { role: "ai" | "tester"; text: string };
type Rubric = { specific: number; reproducible: number; new: number; actionable: number };
type Preview = { rubric: Rubric; score: number; tips: string[]; likely_new: boolean; credits: number; firstFinderBonus: number };
export type DoneFeedback = {
  score: number; rubric: Rubric; reasons: Record<keyof Rubric, string>; credits: number; first_finder: boolean; first_finder_credits: number;
  founder_adjustment?: number; adjustment_reason?: string;
};
type Status = "idle" | "connecting" | "thinking" | "speaking" | "listening" | "done" | "error";

const LANG_NOTE: Record<string, string> = { en: "English", de: "German", fr: "French", es: "Spanish", pt: "Portuguese" };

export function FeedbackClient(p: {
  sessionId: string; testId: string; productName: string; founderName: string; lang: string; initial: LiveState; done: DoneFeedback | null; hasRecording: boolean;
}) {
  const [mode, setMode] = useState<"voice" | "text">("voice");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [typed, setTyped] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [scoring, setScoring] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [heard, setHeard] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<DoneFeedback | null>(p.done);
  const [state, setState] = useState<LiveState>(p.initial);
  const [hasRecording, setHasRecording] = useState(p.hasRecording);
  const ws = useRef<WebSocket | null>(null);
  const mic = useRef<MicPipe | null>(null);
  const micStream = useRef<MediaStream | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const convoEnd = useRef<HTMLDivElement>(null);

  // Recording analysis runs in the background; keep the step credits fresh.
  useEffect(() => {
    if (state.analysisStatus === "done" || state.analysisStatus === "failed" || state.analysisStatus === "none") return;
    const t = setInterval(async () => {
      const r = await fetch(`/api/sessions/${p.sessionId}/state`, { cache: "no-store" });
      if (r.ok) setState(await r.json());
    }, 4000);
    return () => clearInterval(t);
  }, [p.sessionId, state.analysisStatus]);

  useEffect(() => {
    convoEnd.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [turns, heard]);

  const runPreview = useCallback(async (t: Turn[], txt: string) => {
    setScoring(true);
    const r = await fetch(`/api/sessions/${p.sessionId}/feedback/preview`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ turns: t, text: txt }) });
    if (r.ok) setPreview(await r.json());
    setScoring(false);
  }, [p.sessionId]);

  // Typed mode: live score after a short pause.
  useEffect(() => {
    if (mode !== "text" || result) return;
    if (text.trim().split(/\s+/).filter(Boolean).length < 3) return;
    const t = setTimeout(() => void runPreview(turns, text), 1400);
    return () => clearTimeout(t);
  }, [text, mode, turns, result, runPreview]);

  const stopVoice = useCallback(() => {
    mic.current?.close();
    mic.current = null;
    micStream.current?.getTracks().forEach((t) => t.stop());
    micStream.current = null;
    ws.current?.close();
    ws.current = null;
    audio.current?.pause();
  }, []);
  useEffect(() => stopVoice, [stopVoice]);

  async function startInterview() {
    setError(null);
    setStatus("connecting");
    try {
      micStream.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
    } catch {
      setStatus("idle");
      setError("Microphone access was blocked. Allow it in the browser bar, or switch to Type.");
      return;
    }
    const sock = new WebSocket(wsUrl(`/ws/interview?session=${p.sessionId}&lang=${p.lang}`));
    ws.current = sock;
    const local: Turn[] = [];
    sock.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.type === "thinking") setStatus("thinking");
      else if (m.type === "ai") {
        local.push({ role: "ai", text: m.text });
        setTurns([...local]);
        setStatus("speaking");
        const listen = () => {
          if (m.final) return;
          sock.readyState === WebSocket.OPEN && sock.send(JSON.stringify({ type: "listening" }));
          setHeard("");
          setStatus("listening");
        };
        if (m.audio) {
          const a = new Audio(`data:${m.mime ?? "audio/wav"};base64,${m.audio}`);
          audio.current = a;
          a.onended = listen;
          a.play().catch(listen);
        } else setTimeout(listen, 400);
      } else if (m.type === "partial") setHeard(m.text);
      else if (m.type === "turn") {
        setHeard("");
        local.push({ role: "tester", text: m.text });
        setTurns([...local]);
        void runPreview([...local], text);
      } else if (m.type === "done") {
        setStatus("done");
        mic.current?.close();
        mic.current = null;
        micStream.current?.getTracks().forEach((t) => t.stop());
        sock.close();
      } else if (m.type === "error") {
        setError(m.message);
        setStatus("error");
      }
    };
    sock.onclose = () => setStatus((s) => (s === "done" ? s : s === "idle" ? s : local.length ? "done" : "error"));
    try {
      mic.current = await startPcm(micStream.current, (b64) => {
        if (sock.readyState === WebSocket.OPEN) sock.send(JSON.stringify({ type: "audio", audio: b64 }));
      });
    } catch {
      setError("Voice isn't supported in this browser. Switch to Type.");
      stopVoice();
      setStatus("error");
    }
  }

  function sendTyped() {
    const t = typed.trim();
    if (!t || !ws.current) return;
    audio.current?.pause();
    ws.current.send(JSON.stringify({ type: "text", text: t }));
    setTyped("");
  }

  async function submit() {
    setSubmitting(true);
    setError(null);
    stopVoice();
    const r = await fetch(`/api/sessions/${p.sessionId}/feedback`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, turns, mode: turns.length ? "voice" : "text" }),
    });
    const j = await r.json().catch(() => ({}));
    setSubmitting(false);
    if (!r.ok) return setError(j.error ?? "Could not send your feedback");
    setResult({ score: j.score, rubric: j.rubric, reasons: j.reasons, credits: j.credits, first_finder: j.firstFinder, first_finder_credits: j.firstFinderCredits });
    setState((s) => ({ ...s, totals: j.totals }));
  }

  async function deleteRecording() {
    if (!confirm("Delete your recording? The founder won't be able to watch it any more. Verified credits stay.")) return;
    const r = await fetch(`/api/recordings/${p.sessionId}`, { method: "DELETE" });
    if (r.ok) setHasRecording(false);
  }

  if (result) return <Result p={p} result={result} state={state} hasRecording={hasRecording} onDelete={deleteRecording} />;

  const wordCount = (text + " " + turns.filter((t) => t.role === "tester").map((t) => t.text).join(" ")).trim().split(/\s+/).filter(Boolean).length;
  const canSend = wordCount >= 3 && status !== "connecting" && status !== "thinking";
  const worth = (preview?.credits ?? 0) + (preview?.likely_new ? preview.firstFinderBonus : 0);

  return (
    <div className="mx-auto flex max-w-[640px] flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <Link href={`/t/tests/${p.testId}`} className="inline-flex min-h-10 items-center text-[14px] font-semibold text-ink-2 no-underline">← {p.productName}</Link>
        <Tabs selectedKey={mode} onSelectionChange={(k) => { setMode(k as "voice" | "text"); if (k === "text") { stopVoice(); if (status !== "done") setStatus(turns.length ? "done" : "idle"); } }}>
          <Tabs.ListContainer>
            <Tabs.List aria-label="Answer by">
              <Tabs.Tab id="voice">Voice<Tabs.Indicator /></Tabs.Tab>
              <Tabs.Tab id="text">Type<Tabs.Indicator /></Tabs.Tab>
            </Tabs.List>
          </Tabs.ListContainer>
        </Tabs>
      </div>

      <AnalysisNote state={state} productName={p.productName} />

      <section aria-label="Insight score" className="rounded-[16px] bg-ink p-4 text-white">
        <div className="flex items-end justify-between">
          <div>
            <div className="text-[12.5px] text-faint">Insight score {scoring && <span className="ml-1 animate-pulse">· scoring…</span>}</div>
            <div className="num text-[38px] font-semibold leading-tight tracking-tight">{(preview?.score ?? 0).toFixed(1)}<span className="text-[16px] text-faint"> / 10</span></div>
          </div>
          <div className="text-right">
            <div className="text-[12.5px] text-faint">You'd earn</div>
            <div className="num text-[24px] font-semibold text-amber">+{worth} cr</div>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-4 gap-1.5">
          {RULES.map((r) => {
            const v = preview?.rubric[r.key] ?? 0;
            return (
              <div key={r.key} className="flex flex-col gap-1" title={r.hint}>
                <div className="h-[5px] overflow-hidden rounded-[3px] bg-white/20"><div className="h-full bg-amber" style={{ width: `${(v / 2.5) * 100}%` }} /></div>
                <span className={`text-[11px] font-bold ${v > 0 ? "text-white" : "text-faint"}`}>{r.label}</span>
              </div>
            );
          })}
        </div>
        {preview?.tips?.length ? (
          <div className="mt-3 border-t border-white/10 pt-2.5 text-[12.5px] text-faint">
            <span className="font-bold text-white">Coach: </span>{preview.tips.join(" · ")}
          </div>
        ) : null}
      </section>

      {mode === "voice" ? (
        <>
          <section aria-label="Conversation" className="flex min-h-[220px] flex-col justify-end gap-2" aria-live="polite">
            {turns.length === 0 && status === "idle" && (
              <div className="rounded-[16px] border border-line bg-white px-4 py-3 text-[14px] leading-snug">
                A short voice interview (3–4 questions) about what got in your way. It's in {LANG_NOTE[p.lang] ?? "English"}; answer in your own words.
              </div>
            )}
            {turns.map((t, i) => (
              <div key={i} className={`flex ${t.role === "ai" ? "justify-start" : "justify-end"}`}>
                <div className={`max-w-[84%] rounded-[16px] px-[13px] py-2.5 text-[14px] leading-snug ${t.role === "ai" ? "border border-line bg-white text-ink" : "bg-cobalt text-white"}`}>{t.text}</div>
              </div>
            ))}
            {heard && (
              <div className="flex justify-end"><div className="max-w-[84%] rounded-[16px] border border-dashed border-cobalt px-[13px] py-2.5 text-[14px] text-ink-2">{heard}…</div></div>
            )}
            {preview?.likely_new && turns.length > 1 && (
              <div className="rounded-[14px] bg-amber-tint px-[13px] py-2.5 text-[13px] leading-snug text-amber-deep">
                <strong className="font-extrabold">Looks new.</strong> If nobody else reported it, you get the first-finder bonus: +{preview.firstFinderBonus} cr.
              </div>
            )}
            <div ref={convoEnd} />
          </section>

          <section aria-label="Answer" className="flex flex-col items-center gap-2.5">
            {status === "idle" || status === "error" ? (
              <>
                <button onClick={startInterview} aria-label="Start the voice interview" className="box-content inline-flex h-[76px] w-[76px] items-center justify-center rounded-full border-8 border-[#E8EDFF] bg-cobalt text-white">
                  <MicIcon />
                </button>
                <div className="text-[12.5px] text-mute">Tap to start · voice by Gradium</div>
              </>
            ) : status !== "done" ? (
              <>
                <div className={`box-content inline-flex h-[76px] w-[76px] items-center justify-center rounded-full border-8 text-white ${status === "listening" ? "animate-pulse border-[#E8EDFF] bg-cobalt" : "border-page bg-ink-2"}`} aria-hidden>
                  <MicIcon />
                </div>
                <div className="text-[12.5px] text-mute" role="status">
                  {status === "connecting" ? "Connecting…" : status === "thinking" ? "Thinking of the next question…" : status === "speaking" ? "Listen…" : "Listening. Pause when you're done."}
                </div>
                <div className="flex w-full flex-wrap justify-center gap-2">
                  {status === "listening" && heard && <Button variant="secondary" size="sm" onPress={() => ws.current?.send(JSON.stringify({ type: "end_turn" }))}>Done talking</Button>}
                  <Button variant="ghost" size="sm" onPress={() => ws.current?.send(JSON.stringify({ type: "finish" }))}>End interview</Button>
                </div>
                <form className="flex w-full gap-2" onSubmit={(e) => { e.preventDefault(); sendTyped(); }}>
                  <input value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={2000} placeholder="Or type your answer" aria-label="Type your answer" className="h-11 flex-1 rounded-[12px] border border-line bg-white px-3 text-[14px]" />
                  <Button type="submit" variant="secondary" isDisabled={!typed.trim() || status === "thinking"}>Send</Button>
                </form>
              </>
            ) : null}
          </section>
        </>
      ) : (
        <section aria-label="Type your feedback" className="rounded-[16px] bg-white p-4 shadow-card">
          <label htmlFor="fb-text" className="text-[14px] font-bold">What got in your way?</label>
          <p className="m-0 mb-2 mt-1 text-[12.5px] text-mute">Name the screen, say how to make it happen again, and what you'd change.</p>
          <TextArea id="fb-text" value={text} onChange={(e) => setText(e.target.value)} rows={7} maxLength={6000} className="w-full" placeholder="On the Import screen, my scanned PDF kept spinning with no error. It happens with any scanned PDF over ~10 pages. An error after a few seconds and a 'paste text instead' button would help." />
        </section>
      )}

      {error && <p role="alert" className="m-0 rounded-[14px] bg-rose-tint px-4 py-3 text-[13.5px] text-rose-ink">{error}</p>}

      {(status === "done" || mode === "text" || turns.some((t) => t.role === "tester")) && (
        <div className="flex flex-col gap-1.5">
          <button onClick={submit} disabled={!canSend || submitting} className="flex min-h-[54px] w-full items-center justify-center rounded-[16px] bg-amber text-[16px] font-extrabold text-[#1A1206] disabled:opacity-50">
            {submitting ? "Scoring your feedback…" : `Send feedback${worth ? ` · +${worth} cr` : ""}`}
          </button>
          <div className="text-center text-[12px] text-mute">Scored on usefulness, never on whether you liked the app.</div>
        </div>
      )}
    </div>
  );
}

function MicIcon() {
  return (
    <svg aria-hidden width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
  );
}

function AnalysisNote({ state, productName }: { state: LiveState; productName: string }) {
  const verified = state.steps.filter((s) => s.state === "verified").length;
  if (state.analysisStatus === "pending" || state.analysisStatus === "running") {
    return <div className="rounded-[14px] bg-cobalt-tint px-4 py-2.5 text-[13px] text-ink" role="status"><span className="animate-pulse">●</span> The AI is checking your {productName} recording to confirm your steps…</div>;
  }
  if (state.analysisStatus === "done") {
    return <div className="rounded-[14px] bg-green-tint px-4 py-2.5 text-[13px] text-green-ink" role="status">Recording checked: {verified} of {state.steps.length} steps verified · {crEur(state.totals.steps)} locked in.</div>;
  }
  if (state.analysisStatus === "failed") {
    return <div className="rounded-[14px] bg-subtle px-4 py-2.5 text-[13px] text-mute" role="status">We couldn't check the recording automatically; the founder will review your steps.</div>;
  }
  return null;
}

function Result({ p, result, state, hasRecording, onDelete }: {
  p: { productName: string; founderName: string; sessionId: string }; result: DoneFeedback; state: LiveState; hasRecording: boolean; onDelete: () => void;
}) {
  const t = state.totals;
  const adj = result.founder_adjustment ?? 0;
  return (
    <div className="mx-auto flex max-w-[640px] flex-col gap-3">
      <AnalysisNote state={state} productName={p.productName} />
      <section className="rounded-[16px] bg-ink p-5 text-white">
        <div className="text-[12.5px] text-faint">Your insight score</div>
        <div className="num text-[44px] font-semibold leading-tight tracking-tight">{(result.score + adj).toFixed(1)}<span className="text-[16px] text-faint"> / 10</span></div>
        {adj !== 0 && <div className="text-[12.5px] text-faint">Founder adjusted by {adj > 0 ? "+" : ""}{adj}: {result.adjustment_reason}</div>}
        <div className="mt-4 flex flex-col gap-2.5">
          {RULES.map((r) => (
            <div key={r.key}>
              <div className="flex justify-between text-[13px]"><span className="font-bold">{r.label}</span><span className="num text-faint">{(result.rubric?.[r.key] ?? 0).toFixed(2)} / 2.5</span></div>
              <div className="mt-1 h-[5px] overflow-hidden rounded-[3px] bg-white/20"><div className="h-full bg-amber" style={{ width: `${((result.rubric?.[r.key] ?? 0) / 2.5) * 100}%` }} /></div>
              {result.reasons?.[r.key] && <div className="mt-1 text-[12.5px] leading-snug text-faint">{result.reasons[r.key]}</div>}
            </div>
          ))}
        </div>
      </section>
      {result.first_finder && (
        <div className="rounded-[14px] bg-amber-tint px-4 py-3 text-[13.5px] text-amber-deep">
          <strong className="font-extrabold">You're the first to report this.</strong> First-finder bonus: +{result.first_finder_credits} cr.
        </div>
      )}
      <section className="rounded-[16px] bg-white p-5 shadow-card">
        <h2 className="m-0 text-[15px] font-extrabold">What you earned on {p.productName}</h2>
        <dl className="num m-0 mt-3 grid grid-cols-[1fr_auto] gap-y-1.5 text-[14px]">
          <dt className="text-ink-2">Verified steps</dt><dd className="m-0 text-right">{t.steps} cr</dd>
          <dt className="text-ink-2">Feedback ({result.score.toFixed(1)} / 10)</dt><dd className="m-0 text-right">{t.feedback} cr</dd>
          {t.firstFinder > 0 && (<><dt className="text-ink-2">First-finder bonus</dt><dd className="m-0 text-right">{t.firstFinder} cr</dd></>)}
          <dt className="border-t border-line pt-1.5 font-bold">Total</dt><dd className="m-0 border-t border-line pt-1.5 text-right font-extrabold text-amber-ink">{crEur(t.total)}</dd>
        </dl>
        {t.pending > 0 && <p className="m-0 mt-2 text-[12.5px] text-mute">{t.pending} cr more are waiting for the recording check.</p>}
        <p className="m-0 mt-3 text-[12.5px] text-mute">Waiting until {p.founderName} pays you directly and marks it paid. Alpha never holds money.</p>
      </section>
      <Link href="/t/rewards" className="flex min-h-[54px] w-full items-center justify-center rounded-[16px] bg-ink text-[16px] font-extrabold text-white no-underline">See your rewards</Link>
      {hasRecording ? (
        <button onClick={onDelete} className="text-[12.5px] text-mute underline">Delete my recording</button>
      ) : (
        <p className="m-0 text-center text-[12.5px] text-mute">No recording is stored for this test.</p>
      )}
    </div>
  );
}
