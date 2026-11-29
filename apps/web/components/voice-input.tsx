"use client";
import { useEffect, useRef, useState } from "react";
import { Button, Label, TextArea, TextField } from "@heroui/react";
import { startPcm, type MicPipe } from "@/app/t/tests/[id]/live/pcm";

const MAX_S = 170; // server accepts ~3 minutes of 24 kHz PCM16

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Record-or-type input. Voice goes to Gradium via our server; if that fails the founder just types. Always ends with editable text. */
export function VoiceInput({ value, onChange, label, placeholder, rows = 6 }: { value: string; onChange: (v: string) => void; label: string; placeholder?: string; rows?: number }) {
  const [state, setState] = useState<"idle" | "recording" | "transcribing">("idle");
  const [secs, setSecs] = useState(0);
  const [level, setLevel] = useState(0);
  const [err, setErr] = useState("");
  const pipe = useRef<MicPipe | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<Uint8Array[]>([]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const cleanup = () => {
    if (timer.current) clearInterval(timer.current);
    pipe.current?.close();
    stream.current?.getTracks().forEach((t) => t.stop());
    pipe.current = null; stream.current = null;
  };
  useEffect(() => cleanup, []);

  async function start() {
    setErr("");
    chunks.current = [];
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
    } catch {
      setErr("We couldn't use your microphone (permission denied or no mic). You can type instead.");
      return;
    }
    try {
      pipe.current = await startPcm(stream.current, (b64) => chunks.current.push(b64ToBytes(b64)));
    } catch {
      cleanup();
      return setErr("Recording isn't supported in this browser. Please type instead.");
    }
    setSecs(0);
    setState("recording");
    const t0 = Date.now();
    timer.current = setInterval(() => {
      const s = Math.floor((Date.now() - t0) / 1000);
      setSecs(s);
      setLevel(pipe.current?.level() ?? 0);
      if (s >= MAX_S) void stop();
    }, 150);
  }

  async function stop() {
    if (state === "transcribing") return;
    cleanup();
    setState("transcribing");
    const total = chunks.current.reduce((a, c) => a + c.length, 0);
    const pcm = new Uint8Array(total);
    let o = 0;
    for (const c of chunks.current) { pcm.set(c, o); o += c.length; }
    try {
      const r = await fetch("/api/f/briefs/transcribe", { method: "POST", headers: { "content-type": "application/octet-stream" }, body: pcm });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.text) onChange(value.trim() ? `${value.trim()} ${j.text}` : j.text);
      else setErr(j.error ?? "We couldn't transcribe that. Please type it instead.");
    } catch {
      setErr("No connection while transcribing. Please type it instead.");
    }
    setState("idle");
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3 rounded-[14px] bg-subtle p-3">
        {state === "recording" ? (
          <>
            <span className="relative flex size-3" aria-hidden><span className="absolute inline-flex size-full animate-ping rounded-full bg-rose opacity-60" /><span className="relative inline-flex size-3 rounded-full bg-rose" /></span>
            <span role="status" className="text-[14px] font-semibold">Recording {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")}</span>
            <span className="h-2 w-24 overflow-hidden rounded-full bg-line" aria-hidden><span className="block h-full bg-rose transition-all" style={{ width: `${Math.round(level * 100)}%` }} /></span>
            <Button variant="danger" onPress={stop}>Stop</Button>
          </>
        ) : (
          <>
            <Button variant="secondary" isPending={state === "transcribing"} onPress={start}>{value.trim() ? "Record more" : "Record with your voice"}</Button>
            {value.trim() && state === "idle" && <Button variant="ghost" onPress={() => { onChange(""); setErr(""); }}>Re-record from scratch</Button>}
            <span className="text-[12.5px] text-mute">{state === "transcribing" ? "Transcribing…" : "Up to about 3 minutes. Your audio isn't stored."}</span>
          </>
        )}
      </div>
      {err && <p role="alert" className="m-0 text-[13px] text-rose-ink">{err}</p>}
      <TextField value={value} onChange={onChange} className="w-full">
        <Label>{label}</Label>
        <TextArea rows={rows} maxLength={6000} placeholder={placeholder} />
      </TextField>
    </div>
  );
}
