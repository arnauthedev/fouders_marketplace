"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Plays a tester's recording in place, starting just before moment `t`. Video comes from the private, auth-checked recordings route. */
export function InlineClip({ sessionId, t, label, quote, chapters = [], autoPlay = false }: {
  sessionId: string; t: number; label?: string; quote?: string; chapters?: { t: number; label: string; tone?: "rose" | "cobalt" }[]; autoPlay?: boolean;
}) {
  const v = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState(false);
  const [now, setNow] = useState(t);
  const start = Math.max(0, t - 2);

  useEffect(() => {
    const el = v.current;
    if (!el) return;
    setErr(false);
    const go = () => {
      // MediaRecorder webm often reports Infinity until probed; seek far, then back.
      if (!Number.isFinite(el.duration)) {
        el.currentTime = 1e7;
        el.addEventListener("timeupdate", () => { el.currentTime = start; if (autoPlay) el.play().catch(() => {}); }, { once: true });
      } else {
        el.currentTime = Math.min(start, Math.max(0, el.duration - 0.5));
        if (autoPlay) el.play().catch(() => {});
      }
    };
    if (el.readyState >= 1) go(); else el.addEventListener("loadedmetadata", go, { once: true });
    return () => el.removeEventListener("loadedmetadata", go);
  }, [sessionId, start, autoPlay]);

  const seek = (s: number) => { const el = v.current; if (!el) return; el.currentTime = Math.max(0, s - 2); el.play().catch(() => {}); };

  return (
    <div className="flex flex-col gap-2">
      <div className="relative overflow-hidden rounded-[14px] bg-ink">
        {err ? (
          <div className="flex aspect-video items-center justify-center px-6 text-center text-[13px] text-white/70">This recording isn’t available (deleted by the tester, or still uploading).</div>
        ) : (
          <video key={sessionId} ref={v} src={`/api/recordings/${sessionId}`} controls muted={autoPlay} preload="metadata" playsInline
            className="aspect-video w-full bg-ink" onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)} onError={() => setErr(true)} />
        )}
        {label && !err && (
          <span className="pointer-events-none absolute left-3 top-3 flex max-w-[80%] items-center gap-1.5 rounded-full bg-rose px-2.5 py-1 text-[11.5px] font-bold text-white">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-white" /><span className="truncate">{label}</span><span className="num shrink-0 opacity-80">· {fmt(t)}</span>
          </span>
        )}
      </div>
      {quote && <p className="m-0 text-[13px] text-ink-2">“{quote}”</p>}
      {chapters.length > 0 && (
        <div className="flex flex-wrap gap-1.5" aria-label="Jump to moment">
          {chapters.map((c, i) => {
            const active = now >= c.t - 2 && (i === chapters.length - 1 || now < chapters[i + 1].t - 2);
            return (
              <button key={i} type="button" onClick={() => seek(c.t)}
                className={`num rounded-full border px-2.5 py-1 text-[12px] font-semibold ${active ? "border-ink bg-ink text-white" : c.tone === "rose" ? "border-rose/30 bg-rose-tint text-rose-ink hover:border-rose" : "border-line bg-white text-ink-2 hover:border-ink"}`}>
                {fmt(c.t)} · {c.label.slice(0, 42)}
              </button>
            );
          })}
        </div>
      )}
      <Link className="link self-start text-[12.5px] font-semibold" href={`/f/sessions/${sessionId}?t=${Math.floor(t)}`}>Open the full session →</Link>
    </div>
  );
}
