"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@heroui/react";

export type Marker = { t: number; label: string; kind: "step" | "struggle"; n?: number };
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Recording player with step and struggle markers. Video comes from the private, auth-checked recordings route. */
export function Replay({ sessionId, startAt, markers, transcript }: { sessionId: string; startAt: number; markers: Marker[]; transcript: { t: number; text: string }[] }) {
  const v = useRef<HTMLVideoElement>(null);
  const [dur, setDur] = useState(0);
  const [now, setNow] = useState(startAt);
  const [rate, setRate] = useState(1);
  const [err, setErr] = useState(false);
  const total = dur > 0 && Number.isFinite(dur) ? dur : Math.max(...markers.map((m) => m.t + 5), ...transcript.map((l) => l.t + 5), 1);

  useEffect(() => {
    const el = v.current;
    if (!el) return;
    const onMeta = () => {
      // MediaRecorder webm files often report Infinity until the end is probed.
      if (!Number.isFinite(el.duration)) {
        el.currentTime = 1e7;
        el.addEventListener("timeupdate", function fix() { el.removeEventListener("timeupdate", fix); setDur(el.duration); el.currentTime = startAt; }, { once: true });
      } else {
        setDur(el.duration);
        if (startAt) el.currentTime = startAt;
      }
    };
    el.addEventListener("loadedmetadata", onMeta);
    return () => el.removeEventListener("loadedmetadata", onMeta);
  }, [startAt]);

  const seek = (t: number) => {
    const el = v.current;
    if (!el) return;
    el.currentTime = Math.max(0, t - 2);
    el.play().catch(() => {});
  };
  const current = markers.filter((m) => m.t <= now + 1).sort((a, b) => b.t - a.t)[0];
  const moments = [...markers].sort((a, b) => a.t - b.t);

  return (
    <div className="flex flex-col gap-3">
      <div className="relative overflow-hidden rounded-[14px] bg-ink">
        {err ? (
          <div className="flex aspect-video items-center justify-center text-[13px] text-white/70">The recording could not be loaded.</div>
        ) : (
          <video ref={v} src={`/api/recordings/${sessionId}`} controls preload="metadata" playsInline className="aspect-video w-full bg-ink"
            onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)} onError={() => setErr(true)} />
        )}
        {current && (
          <span className={`pointer-events-none absolute left-3 top-3 rounded-full px-2.5 py-1 text-[11.5px] font-bold text-white ${current.kind === "struggle" ? "bg-rose" : "bg-cobalt"}`}>{current.label}</span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-mute">
        <span className="num">{fmt(now)} / {fmt(total)}</span>
        <span className="flex-1" />
        {[1, 1.5, 2].map((r) => (
          <Button key={r} size="sm" variant={rate === r ? "primary" : "ghost"} onPress={() => { setRate(r); if (v.current) v.current.playbackRate = r; }}>{r}×</Button>
        ))}
      </div>
      <div aria-label="Timeline" className="grid grid-cols-[72px_1fr] items-center gap-x-3 gap-y-2 text-[11.5px] text-mute">
        <span>Steps</span>
        <div className="relative h-6 rounded-full bg-page">
          {markers.filter((m) => m.kind === "step").map((m, i) => (
            <button key={i} type="button" title={`${fmt(m.t)} · ${m.label}`} aria-label={`Jump to ${m.label} at ${fmt(m.t)}`} onClick={() => seek(m.t)}
              className="num absolute top-0.5 inline-flex h-5 w-5 -translate-x-1/2 items-center justify-center rounded-full bg-cobalt text-[10.5px] font-bold text-white" style={{ left: `${Math.min(100, (m.t / total) * 100)}%` }}>{m.n ?? "•"}</button>
          ))}
          <span className="absolute top-0 h-6 w-0.5 bg-ink" style={{ left: `${(now / total) * 100}%` }} aria-hidden />
        </div>
        <span>Struggle</span>
        <div className="relative h-3 rounded-full bg-page">
          {markers.filter((m) => m.kind === "struggle").map((m, i) => (
            <button key={i} type="button" title={`${fmt(m.t)} · ${m.label}`} aria-label={`Jump to struggle: ${m.label} at ${fmt(m.t)}`} onClick={() => seek(m.t)}
              className="absolute top-0 h-3 w-3 -translate-x-1/2 rounded-full bg-rose" style={{ left: `${(m.t / total) * 100}%` }} />
          ))}
        </div>
        <span>Voice</span>
        <div className="relative h-3 rounded-full bg-page" aria-hidden>
          {transcript.map((l, i) => <span key={i} className="absolute top-0.5 h-2 w-1 rounded-full bg-faint" style={{ left: `${(l.t / total) * 100}%` }} />)}
        </div>
      </div>
      {moments.length > 0 && (
        <div className="flex flex-wrap gap-1.5" aria-label="Moments">
          {moments.map((m, i) => (
            <Button key={i} size="sm" variant="outline" onPress={() => seek(m.t)} className={m.kind === "struggle" ? "text-rose-ink" : ""}>{fmt(m.t)} · {m.label.slice(0, 40)}</Button>
          ))}
        </div>
      )}
    </div>
  );
}
