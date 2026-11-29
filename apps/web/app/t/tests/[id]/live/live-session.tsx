"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button, Checkbox } from "@heroui/react";
import { crEur } from "@/lib/credits";
import type { LiveState } from "@/lib/live-api";
import { startPcm, wsUrl, type MicPipe } from "./pcm";

type Props = {
  sessionId: string; testId: string; productName: string; founderName: string; openUrl: string; joinOption: string;
  hasConsent: boolean; liveAt: string | null; initial: LiveState;
};
type Phase = "setup" | "starting" | "recording" | "paused" | "finishing";
type Line = { t: number; text: string };

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

function pickMime(video: boolean): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  const list = video ? ["video/webm;codecs=vp8,opus", "video/webm;codecs=vp9,opus", "video/webm"] : ["audio/webm;codecs=opus", "audio/webm"];
  return list.find((m) => MediaRecorder.isTypeSupported(m)) ?? null;
}

export function LiveSession(p: Props) {
  const router = useRouter();
  const [state, setState] = useState<LiveState>(p.initial);
  const [phase, setPhase] = useState<Phase>("setup");
  const [mode, setMode] = useState<"screen" | "voice">("screen");
  const [consent, setConsent] = useState({ recording: p.hasConsent, rewards: p.hasConsent, time: p.hasConsent });
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [lines, setLines] = useState<Line[]>([]);
  const [partial, setPartial] = useState<string>("");
  const [levels, setLevels] = useState<number[]>(() => Array(48).fill(0.05));
  const [cur, setCur] = useState<string | null>(null);
  const [busyStep, setBusyStep] = useState<string | null>(null);
  const [uploadIssue, setUploadIssue] = useState(false);
  const [canScreen, setCanScreen] = useState(true);

  const rec = useRef<{ recorder: MediaRecorder | null; streams: MediaStream[]; part: number; offset: number; queue: Promise<void>; mime: string }>({ recorder: null, streams: [], part: 1, offset: 0, queue: Promise.resolve(), mime: "" });
  const mic = useRef<MicPipe | null>(null);
  const ws = useRef<WebSocket | null>(null);
  const recSeconds = useRef(0);

  useEffect(() => {
    setCanScreen(typeof navigator !== "undefined" && !!navigator.mediaDevices && "getDisplayMedia" in navigator.mediaDevices);
  }, []);
  useEffect(() => {
    if (!canScreen) setMode("voice");
  }, [canScreen]);

  // Poll the session state (SDK steps tick automatically, credits lock in).
  const refresh = useCallback(async () => {
    const r = await fetch(`/api/sessions/${p.sessionId}/state`, { cache: "no-store" });
    if (r.ok) setState(await r.json());
  }, [p.sessionId]);
  useEffect(() => {
    const t = setInterval(refresh, 3000);
    return () => clearInterval(t);
  }, [refresh]);

  // Timer + level meter while recording.
  useEffect(() => {
    if (phase !== "recording") return;
    const t = setInterval(() => {
      recSeconds.current += 0.25;
      setElapsed(Math.floor(recSeconds.current));
      const lv = mic.current?.level() ?? 0;
      setLevels((prev) => [...prev.slice(1), Math.max(0.05, lv)]);
    }, 250);
    return () => clearInterval(t);
  }, [phase]);

  const steps = state.steps;
  const current = useMemo(() => {
    if (cur) return steps.find((s) => s.id === cur) ?? steps[0];
    return steps.find((s) => s.state === "todo" || s.state === "rejected") ?? steps[steps.length - 1];
  }, [cur, steps]);
  const maxSteps = steps.reduce((a, s) => a + s.credits, 0);
  const maxTotal = maxSteps + state.feedbackMax + state.firstFinderBonus;
  const earned = state.totals.steps;
  const pending = steps.filter((s) => s.state === "claimed").reduce((a, s) => a + s.credits, 0);

  // ---- uploads (sequential, offset-checked, retried) ----
  const upload = useCallback((blob: Blob) => {
    const r = rec.current;
    r.queue = r.queue.then(async () => {
      const buf = await blob.arrayBuffer();
      const type = r.mime.startsWith("video") ? "video/webm" : "audio/webm";
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          const res = await fetch(`/api/sessions/${p.sessionId}/recording?part=${r.part}&offset=${r.offset}`, { method: "POST", headers: { "content-type": type }, body: buf });
          if (res.ok) {
            r.offset += buf.byteLength;
            setUploadIssue(false);
            return;
          }
          if (res.status === 409 || res.status === 413 || res.status === 403) {
            setUploadIssue(true);
            return;
          }
        } catch {}
        await new Promise((ok) => setTimeout(ok, 1000 * (attempt + 1)));
      }
      setUploadIssue(true);
    });
  }, [p.sessionId]);

  const connectStt = useCallback(() => {
    const sock = new WebSocket(wsUrl(`/ws/stt?session=${p.sessionId}`));
    ws.current = sock;
    sock.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.type === "partial") setPartial(m.text);
      else if (m.type === "line") {
        setPartial("");
        setLines((prev) => [...prev.slice(-30), { t: m.t, text: m.text }]);
      } else if (m.type === "warn" || m.type === "error") setNotice(m.message);
    };
    sock.onclose = () => {
      if (ws.current === sock) ws.current = null;
    };
  }, [p.sessionId]);

  function stopTracks() {
    for (const s of rec.current.streams) s.getTracks().forEach((t) => t.stop());
    rec.current.streams = [];
  }

  async function start() {
    setError(null);
    setNotice(null);
    if (!consent.recording || !consent.rewards || !consent.time) {
      setError("Please tick the three boxes first.");
      return;
    }
    setPhase("starting");
    let screen: MediaStream | null = null;
    let micStream: MediaStream | null = null;
    try {
      if (mode === "screen") {
        screen = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 2, max: 3 }, width: { max: 1280 }, height: { max: 800 } }, audio: false });
      }
    } catch {
      setPhase("setup");
      setError("Screen sharing was not allowed. Try again and pick the tab or window with the product, or switch to voice only.");
      return;
    }
    try {
      micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
    } catch {
      if (mode === "voice") {
        screen?.getTracks().forEach((t) => t.stop());
        setPhase("setup");
        setError("Microphone access was blocked. Voice-only needs the mic; allow it in the browser bar and try again.");
        return;
      }
      setNotice("No microphone: we'll record your screen only, so think-aloud is off. You can still type feedback at the end.");
    }

    const res = await fetch(`/api/sessions/${p.sessionId}/start`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mode, consent: { recording: true, rewards: true, time: true } }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      screen?.getTracks().forEach((t) => t.stop());
      micStream?.getTracks().forEach((t) => t.stop());
      setPhase("setup");
      setError(j.error ?? "Could not start the test");
      return;
    }

    rec.current.streams = [screen, micStream].filter(Boolean) as MediaStream[];
    rec.current.part = j.part;
    rec.current.offset = 0;
    const tracks = [...(screen?.getVideoTracks() ?? []), ...(micStream?.getAudioTracks() ?? [])];
    const mime = pickMime(!!screen);
    if (mime && tracks.length) {
      const recorder = new MediaRecorder(new MediaStream(tracks), { mimeType: mime, videoBitsPerSecond: 220_000, audioBitsPerSecond: 32_000 });
      rec.current.mime = mime;
      rec.current.recorder = recorder;
      recorder.ondataavailable = (e) => { if (e.data.size) upload(e.data); };
      recorder.start(5000);
    } else {
      setNotice("This browser can't record here. Your steps can still be confirmed with screenshots.");
    }
    screen?.getVideoTracks()[0]?.addEventListener("ended", () => {
      setNotice("Screen sharing stopped. Press Resume to share again; nothing is recorded while it's off.");
      pause(true);
    });
    if (micStream) {
      try {
        connectStt();
        mic.current = await startPcm(micStream, (b64) => {
          if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify({ type: "audio", audio: b64 }));
        });
      } catch {
        setNotice("Live transcription is unavailable in this browser; your voice is still recorded.");
      }
    }
    setPhase("recording");
    void refresh();
  }

  function pause(screenEnded = false) {
    const r = rec.current.recorder;
    if (screenEnded) {
      if (r && r.state !== "inactive") r.stop();
      rec.current.recorder = null;
      stopTracks();
      mic.current?.close();
      mic.current = null;
      ws.current?.close();
      setPhase("setup");
      return;
    }
    if (r && r.state === "recording") r.pause();
    mic.current?.setSending(false);
    setPhase("paused");
  }
  function resume() {
    const r = rec.current.recorder;
    if (r && r.state === "paused") r.resume();
    mic.current?.setSending(true);
    setPhase("recording");
  }

  async function claim(stepId: string) {
    setBusyStep(stepId);
    const r = await fetch(`/api/sessions/${p.sessionId}/claim`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ stepId, t: Math.round(recSeconds.current) }) });
    if (r.ok) {
      const s: LiveState = await r.json();
      setState(s);
      const next = s.steps.find((x) => (x.state === "todo" || x.state === "rejected") && x.dayOffset === 0);
      setCur(next?.id ?? null);
    } else setError((await r.json().catch(() => ({}))).error ?? "Could not save that step");
    setBusyStep(null);
  }

  async function screenshot(stepId: string, file: File) {
    setBusyStep(stepId);
    setError(null);
    const r = await fetch(`/api/sessions/${p.sessionId}/screenshot?step=${stepId}`, { method: "POST", headers: { "content-type": file.type }, body: file });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setError(j.error ?? "Upload failed");
    else {
      setState(j.state);
      if (!j.ok) setNotice(`Not confirmed yet: ${j.note || "the screenshot doesn't show this step"}`);
    }
    setBusyStep(null);
  }

  async function finish() {
    if (!confirm("Finish the test? Recording stops and you'll go to the short feedback interview.")) return;
    setPhase("finishing");
    const r = rec.current.recorder;
    if (r && r.state !== "inactive") {
      await new Promise<void>((ok) => {
        r.addEventListener("stop", () => ok(), { once: true });
        r.stop();
      });
    }
    await rec.current.queue;
    stopTracks();
    mic.current?.close();
    ws.current?.close();
    const res = await fetch(`/api/sessions/${p.sessionId}/finish`, { method: "POST" });
    if (!res.ok && res.status !== 409) {
      setError((await res.json().catch(() => ({}))).error ?? "Could not finish");
      setPhase("paused");
      return;
    }
    router.push(`/t/tests/${p.testId}/feedback`);
  }

  useEffect(() => () => {
    stopTracks();
    mic.current?.close();
    ws.current?.close();
  }, []);

  const live = phase === "recording" || phase === "paused" || phase === "finishing";
  const voiceOnly = mode === "voice";

  return (
    <div className="min-h-dvh bg-page text-[14px] text-ink">
      <header className="bg-ink text-white">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-[18px] gap-y-3 px-4 py-3 sm:px-6">
          <Link href="/t" className="text-[20px] font-extrabold tracking-tight text-white no-underline">alpha</Link>
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-[13px] font-bold" role="status">
            <span aria-hidden className={`h-[9px] w-[9px] rounded-full ${phase === "recording" ? "animate-pulse bg-rose" : "bg-faint"}`} />
            {phase === "recording" ? "Recording" : phase === "paused" ? "Paused" : phase === "finishing" ? "Saving…" : "Not recording"}
          </span>
          {live && <span className="num text-[14px] text-faint">{fmt(elapsed)}</span>}
          <span className="hidden text-[13px] text-faint sm:inline">Testing {p.productName}{live ? (voiceOnly ? " · voice" : " · screen + mic") : ""}</span>
          <div className="flex-1" />
          <span className="num inline-flex items-baseline gap-1.5 rounded-full bg-amber px-3.5 py-2 font-extrabold text-[#1A1206]" aria-label="Credits earned">
            <span className="text-[16px]">{earned} cr</span>
            <span className="text-[12px] font-bold">of {maxTotal}</span>
          </span>
          {phase === "recording" && <button onClick={() => pause()} className="h-[38px] rounded-[11px] border border-white/25 px-3.5 text-[13px] font-bold text-white">Pause</button>}
          {phase === "paused" && <button onClick={resume} className="h-[38px] rounded-[11px] border border-white/25 px-3.5 text-[13px] font-bold text-white">Resume</button>}
          {live && (
            <button onClick={finish} disabled={phase === "finishing"} className="h-[38px] rounded-[11px] bg-white px-3.5 text-[13px] font-bold text-ink disabled:opacity-60">
              {phase === "finishing" ? "Saving…" : "Finish test"}
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto flex max-w-[1240px] flex-wrap items-start gap-[18px] px-4 pb-10 pt-[22px] sm:px-6">
        <div className="flex min-w-0 flex-[3_1_560px] flex-col gap-4">
          {(error || notice || uploadIssue) && (
            <div className="flex flex-col gap-2">
              {error && <p role="alert" className="m-0 rounded-[14px] bg-rose-tint px-4 py-3 text-[13.5px] text-rose-ink">{error}</p>}
              {notice && <p role="status" className="m-0 rounded-[14px] bg-cobalt-tint px-4 py-3 text-[13.5px] text-ink">{notice}</p>}
              {uploadIssue && <p role="status" className="m-0 rounded-[14px] bg-cobalt-tint px-4 py-3 text-[13.5px] text-ink">Part of the recording didn't upload. Keep going; your steps can also be confirmed with screenshots.</p>}
            </div>
          )}

          {!live ? (
            <SetupCard
              productName={p.productName}
              founderName={p.founderName}
              canScreen={canScreen}
              mode={mode}
              setMode={setMode}
              consent={consent}
              setConsent={setConsent}
              hasConsent={p.hasConsent}
              starting={phase === "starting"}
              onStart={start}
              resumed={!!p.liveAt}
            />
          ) : (
            current && (
              <section aria-label="Current step" className="rounded-[16px] bg-white p-[22px] shadow-card">
                <div className="flex items-center justify-between gap-2.5">
                  <span className="text-[13px] font-bold text-cobalt">Step {current.ord} of {steps.length}</span>
                  <span className="num rounded-full bg-amber-tint px-2.5 py-1 text-[13px] font-semibold text-amber-ink">+{current.credits} cr</span>
                </div>
                <h1 className="m-0 mt-2.5 text-[26px] font-extrabold tracking-tight sm:text-[30px]">{current.label}</h1>
                {current.description && <p className="m-0 mt-2.5 text-[15.5px] leading-relaxed text-ink-2">{current.description}</p>}
                <div className="mt-[18px] flex flex-wrap gap-2.5">
                  {p.openUrl !== "#" && (
                    <a href={p.openUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center gap-2 rounded-[14px] border border-line px-[18px] font-bold text-ink no-underline">
                      Open {p.productName} ↗
                    </a>
                  )}
                  <StepAction
                    step={current}
                    voiceOnly={voiceOnly}
                    busy={busyStep === current.id}
                    onClaim={() => claim(current.id)}
                    onShot={(f) => screenshot(current.id, f)}
                    onNext={() => {
                      const i = steps.findIndex((s) => s.id === current.id);
                      setCur(steps[Math.min(i + 1, steps.length - 1)]?.id ?? null);
                    }}
                  />
                </div>
                <CheckNote step={current} productName={p.productName} voiceOnly={voiceOnly} />
              </section>
            )
          )}

          <section aria-label="Think aloud" className="rounded-[16px] bg-white px-5 py-[18px] shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="m-0 text-[15px] font-extrabold">Think aloud</h2>
              <span className="text-[12.5px] text-mute">Speak naturally. German, French, Spanish and Portuguese work too.</span>
            </div>
            <div aria-hidden className="mt-3 flex h-12 items-center gap-[3px]">
              {levels.map((l, i) => (
                <span key={i} className={`flex-1 rounded-full ${phase === "recording" && i > levels.length - 8 ? "bg-cobalt" : "bg-[#D4DCFF]"}`} style={{ height: `${Math.round((phase === "recording" ? l : 0.05) * 100)}%`, minHeight: 3 }} />
              ))}
            </div>
            <div className="mt-3 flex max-h-56 flex-col gap-2 overflow-y-auto" aria-live="polite">
              {lines.length === 0 && !partial && (
                <p className="m-0 text-[13.5px] text-mute">{live ? "Say what you're trying to do and what you expect to happen. Your words appear here." : "Your think-aloud transcript appears here once you start."}</p>
              )}
              {lines.slice(-8).map((l, i) => (
                <div key={i} className="flex gap-2.5 text-[14px] leading-snug"><span className="num w-11 shrink-0 text-faint">{fmt(l.t)}</span>{l.text}</div>
              ))}
              {partial && <div className="flex gap-2.5 text-[14px] leading-snug text-mute"><span className="w-11 shrink-0">…</span>{partial}</div>}
            </div>
            <div className="mt-3 flex flex-wrap gap-2 text-[12.5px]">
              <span className="rounded-full bg-cobalt-tint px-3 py-1 text-ink">Tip: say what you expected to happen</span>
              <span className="rounded-full bg-cobalt-tint px-3 py-1 text-ink">Stuck for 30 s? Say why</span>
            </div>
          </section>
        </div>

        <aside className="flex min-w-0 flex-[1_1_300px] flex-col gap-4">
          <section aria-label="Steps" className="rounded-[16px] bg-white px-5 py-[18px] shadow-card">
            <div className="flex items-center justify-between gap-2">
              <h2 className="m-0 text-[15px] font-extrabold">Your steps</h2>
              <span className="text-[12px] text-mute">credits lock in when verified</span>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-page" role="progressbar" aria-valuenow={earned} aria-valuemin={0} aria-valuemax={maxTotal} aria-label="Credits earned">
              <div className="h-full rounded-full bg-amber" style={{ width: `${maxTotal ? Math.round((earned / maxTotal) * 100) : 0}%` }} />
            </div>
            <ol className="m-0 mt-3 flex list-none flex-col gap-2 p-0">
              {steps.map((s) => {
                const active = live && current?.id === s.id;
                const done = s.state === "verified";
                return (
                  <li key={s.id}>
                    <button
                      onClick={() => live && setCur(s.id)}
                      className={`flex w-full items-center gap-2.5 rounded-[12px] px-3 py-2.5 text-left ${active ? "border-2 border-ink bg-white" : "border border-page bg-subtle"}`}
                    >
                      <span className={`num inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-bold ${done ? "bg-amber text-[#1A1206]" : s.state === "claimed" ? "bg-cobalt-tint text-cobalt" : s.state === "rejected" ? "bg-rose-tint text-rose-ink" : active ? "bg-ink text-white" : "bg-line text-mute"}`}>
                        {done ? "✓" : s.state === "claimed" ? "…" : s.state === "rejected" ? "!" : s.ord}
                      </span>
                      <span className={`flex-1 text-[13.5px] ${done ? "text-mute" : "text-ink"}`}>
                        {s.label}
                        {s.dayOffset > 0 && <span className="ml-1.5 text-[11.5px] text-mute">· day {s.dayOffset + 1}</span>}
                        {s.verification === "sdk" && !done && <span className="ml-1.5 text-[11.5px] text-cobalt">· auto</span>}
                      </span>
                      <span className={`num text-[12.5px] ${done ? "font-bold text-amber-ink" : "text-mute"}`}>{done ? `+${s.credits} ✓` : `${s.credits} cr`}</span>
                    </button>
                  </li>
                );
              })}
              <li className="flex items-center gap-2.5 rounded-[12px] border border-page bg-subtle px-3 py-2.5">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-line text-[12px] font-bold text-mute">★</span>
                <span className="flex-1 text-[13.5px]">Feedback interview</span>
                <span className="num text-[12.5px] text-mute">up to {state.feedbackMax + state.firstFinderBonus} cr</span>
              </li>
            </ol>
            <div className="mt-3 text-[12.5px] text-mute">
              Earned so far <strong className="num text-amber-ink">{crEur(earned)}</strong>
              {pending > 0 && <> · <span className="num">{pending} cr</span> waiting for the AI check</>}
            </div>
          </section>
          <section aria-label="Privacy" className="rounded-[16px] bg-white px-5 py-[18px] text-[13px] leading-relaxed text-ink-2 shadow-card">
            <h2 className="m-0 mb-2 text-[15px] font-extrabold text-ink">What's being recorded</h2>
            <div>✓ Only the {voiceOnly ? "microphone" : "screen, tab or window you share, and your mic"}</div>
            <div>✓ Pause anytime; paused time is never recorded</div>
            <div>✓ Only {p.founderName} (the founder) sees it. You can delete it after the test.</div>
            <div>✓ Credits never depend on whether you like {p.productName}</div>
          </section>
        </aside>
      </main>
    </div>
  );
}

function SetupCard(props: {
  productName: string; founderName: string; canScreen: boolean; mode: "screen" | "voice"; setMode: (m: "screen" | "voice") => void;
  consent: { recording: boolean; rewards: boolean; time: boolean }; setConsent: (c: { recording: boolean; rewards: boolean; time: boolean }) => void;
  hasConsent: boolean; starting: boolean; onStart: () => void; resumed: boolean;
}) {
  const c = props.consent;
  const all = c.recording && c.rewards && c.time;
  return (
    <section aria-label="Start recording" className="rounded-[16px] bg-white p-[22px] shadow-card">
      <span className="text-[13px] font-bold text-cobalt">{props.resumed ? "Continue your test" : "Before you start"}</span>
      <h1 className="m-0 mt-2 text-[26px] font-extrabold tracking-tight sm:text-[30px]">{props.resumed ? "Share your screen again to continue" : `Record your session with ${props.productName}`}</h1>
      <p className="m-0 mt-2.5 text-[15px] leading-relaxed text-ink-2">
        You'll share {props.mode === "screen" ? "the tab or window with the product and your microphone" : "your microphone"}. The AI checks the recording to confirm each step, so no screenshots are needed.
        Talk while you use it: what you try, what you expect, where you get stuck.
      </p>
      <div role="radiogroup" aria-label="How to record" className="mt-4 grid gap-2.5 sm:grid-cols-2">
        {[
          { k: "screen" as const, t: "Screen + voice", d: "Desktop browsers. Best evidence, credits confirm automatically.", disabled: !props.canScreen },
          { k: "voice" as const, t: "Voice only", d: "For phones. Confirm steps with a screenshot each.", disabled: false },
        ].map((o) => (
          <button
            key={o.k}
            role="radio"
            aria-checked={props.mode === o.k}
            disabled={o.disabled}
            onClick={() => props.setMode(o.k)}
            className={`rounded-[14px] p-3.5 text-left disabled:opacity-50 ${props.mode === o.k ? "border-2 border-ink bg-white" : "border border-line bg-subtle"}`}
          >
            <div className="font-bold">{o.t}</div>
            <div className="mt-0.5 text-[12.5px] text-mute">{o.disabled ? "Not available in this browser" : o.d}</div>
          </button>
        ))}
      </div>
      {!props.hasConsent && (
        <div className="mt-4 flex flex-col gap-2.5 rounded-[14px] bg-subtle p-3.5">
          {([
            ["recording", `I agree to record my ${props.mode === "screen" ? "shared screen and " : ""}voice for this test. Only ${props.founderName} sees it, and I can delete it.`],
            ["rewards", "I understand credits come per verified step and for useful feedback, and the founder pays me directly."],
            ["time", "I have the time this test needs right now."],
          ] as const).map(([k, label]) => (
            <Checkbox key={k} isSelected={c[k]} onChange={(v) => props.setConsent({ ...c, [k]: v })}>
              <Checkbox.Content>
                <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
                <span className="text-[13.5px] leading-snug">{label}</span>
              </Checkbox.Content>
            </Checkbox>
          ))}
        </div>
      )}
      <div className="mt-[18px] flex flex-wrap items-center gap-3">
        <Button size="lg" onPress={props.onStart} isPending={props.starting} isDisabled={!all}>
          {props.mode === "screen" ? "Share screen + mic and start" : "Turn on mic and start"}
        </Button>
        <span className="text-[12.5px] text-mute">Your browser will ask for permission.</span>
      </div>
    </section>
  );
}

function StepAction({ step, voiceOnly, busy, onClaim, onShot, onNext }: {
  step: LiveState["steps"][number]; voiceOnly: boolean; busy: boolean; onClaim: () => void; onShot: (f: File) => void; onNext: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  if (step.state === "verified" || step.state === "claimed") {
    return <button onClick={onNext} className="min-h-12 rounded-[14px] bg-ink px-5 text-[14px] font-extrabold text-white">Next step →</button>;
  }
  if (step.dayOffset > 0) {
    return <span className="inline-flex min-h-12 items-center rounded-[14px] bg-subtle px-4 text-[13.5px] text-mute">Opens on day {step.dayOffset + 1}. We'll remind you.</span>;
  }
  return (
    <>
      {voiceOnly ? (
        <>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" capture="environment" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onShot(f); e.target.value = ""; }} />
          <button onClick={() => fileRef.current?.click()} disabled={busy} className="min-h-12 rounded-[14px] bg-amber px-5 text-[14px] font-extrabold text-[#1A1206] disabled:opacity-60">
            {busy ? "Checking…" : "Upload screenshot"}
          </button>
        </>
      ) : (
        <button onClick={onClaim} disabled={busy} className="min-h-12 rounded-[14px] bg-amber px-5 text-[14px] font-extrabold text-[#1A1206] disabled:opacity-60">
          {busy ? "Saving…" : step.state === "rejected" ? "I did it now" : "I did it"}
        </button>
      )}
    </>
  );
}

function CheckNote({ step, productName, voiceOnly }: { step: LiveState["steps"][number]; productName: string; voiceOnly: boolean }) {
  const text =
    step.state === "verified"
      ? `Verified${step.verifiedBy === "sdk" ? ` by ${productName}` : step.verifiedBy === "screenshot" ? " from your screenshot" : " from your recording"}. +${step.credits} credits locked in.`
      : step.state === "claimed"
        ? "Saved. When you finish, the AI checks your recording to confirm it. No screenshots needed."
        : step.state === "rejected"
          ? `Not confirmed: ${step.note ?? "the AI couldn't see this step"}. Try again and keep it on screen.`
          : step.verification === "sdk"
            ? `${productName} confirms this step automatically when you do it. If it doesn't tick, press “I did it” and the recording is the proof.`
            : voiceOnly
              ? "When you finish, take a screenshot that shows it done and upload it here."
              : "When you finish, press “I did it”. The AI checks your recording to confirm. No screenshots needed.";
  const tone = step.state === "verified" ? "bg-green-tint" : step.state === "rejected" ? "bg-rose-tint" : "bg-[#F4F6FF]";
  return (
    <div className={`mt-4 flex items-start gap-3 rounded-[14px] p-3.5 ${tone}`}>
      <span aria-hidden className="inline-flex h-7 w-7 flex-none items-center justify-center rounded-[8px] bg-white">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={step.state === "verified" ? "#067647" : step.state === "rejected" ? "#B4232B" : "#2D5BFF"} strokeWidth="2.2" strokeLinejoin="round"><path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z" /></svg>
      </span>
      <div className="text-[13.5px] leading-normal text-ink-2">{text}</div>
    </div>
  );
}
