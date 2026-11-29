"use client";
// Microphone → PCM16 mono 24 kHz chunks of 80 ms (1920 samples) for Gradium STT, plus a level meter.

const WORKLET = `
class Pcm24k extends AudioWorkletProcessor {
  constructor() { super(); this.ratio = sampleRate / 24000; this.pos = 0; this.inBuf = new Float32Array(0); this.out = new Int16Array(1920); this.n = 0; this.on = true;
    this.port.onmessage = (e) => { if (e.data && typeof e.data.on === "boolean") this.on = e.data.on; }; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    const merged = new Float32Array(this.inBuf.length + ch.length); merged.set(this.inBuf); merged.set(ch, this.inBuf.length);
    let pos = this.pos;
    while (pos + 1 < merged.length) {
      const i = Math.floor(pos), f = pos - i;
      const v = merged[i] * (1 - f) + merged[i + 1] * f;
      this.out[this.n++] = Math.max(-32768, Math.min(32767, Math.round(v * 32767)));
      if (this.n === 1920) { if (this.on) this.port.postMessage(this.out.buffer.slice(0)); this.n = 0; }
      pos += this.ratio;
    }
    const drop = Math.floor(pos); this.inBuf = merged.slice(drop); this.pos = pos - drop;
    return true;
  }
}
registerProcessor("pcm-24k", Pcm24k);`;

export type MicPipe = {
  setSending(on: boolean): void;
  level(): number;
  close(): void;
};

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Starts sending PCM chunks from `stream` to `onChunk` (base64). */
export async function startPcm(stream: MediaStream, onChunk: (b64: string) => void): Promise<MicPipe> {
  const ctx = new AudioContext();
  const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
  await ctx.audioWorklet.addModule(url);
  URL.revokeObjectURL(url);
  const src = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, "pcm-24k");
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  const data = new Uint8Array(analyser.fftSize);
  node.port.onmessage = (e) => onChunk(toBase64(e.data as ArrayBuffer));
  src.connect(node);
  src.connect(analyser);
  const sink = ctx.createGain();
  sink.gain.value = 0;
  node.connect(sink).connect(ctx.destination); // keeps the worklet running without playing the mic back
  return {
    setSending(on) { node.port.postMessage({ on }); },
    level() {
      analyser.getByteTimeDomainData(data);
      let peak = 0;
      for (const v of data) peak = Math.max(peak, Math.abs(v - 128));
      return Math.min(1, peak / 64);
    },
    close() {
      try { src.disconnect(); node.disconnect(); } catch {}
      if (ctx.state !== "closed") ctx.close().catch(() => {});
    },
  };
}

export function wsUrl(path: string): string {
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${location.host}${path}`;
}
