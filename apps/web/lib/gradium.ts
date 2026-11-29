import "server-only";
import { env } from "./env";

// Gradium voice (docs.gradium.ai). Realtime STT runs through the WebSocket bridge in server/ws.mjs;
// these REST helpers cover TTS and whole-file STT.
export const VOICES: Record<string, string> = {
  en: "Bla6SbVMczYnOhfK", // Marlowe
  de: "MxhgvuHuUER7qjmL", // Jule
  fr: "0fvH6XAKvA748v2v", // Tiphaine
  es: "EttFEG1C64bU6J3t", // Lucio
  pt: "Qit9Oc9fEO9yXsVw", // Caio
};

export async function tts(text: string, lang = "en", format: "wav" | "opus" = "wav"): Promise<{ audio: Buffer; mime: string }> {
  const r = await fetch(`${env.gradiumBase}/speech/tts`, {
    method: "POST",
    headers: { "x-api-key": env.gradiumKey, "content-type": "application/json" },
    body: JSON.stringify({ text: text.slice(0, 1200), voice_id: VOICES[lang] ?? VOICES.en, output_format: format, only_audio: true }),
    redirect: "follow",
    signal: AbortSignal.timeout(30_000),
  });
  if (!r.ok) throw new Error(`Gradium TTS HTTP ${r.status}`);
  return { audio: Buffer.from(await r.arrayBuffer()), mime: format === "wav" ? "audio/wav" : "audio/ogg" };
}

/** Whole-file STT (e.g. a recording's audio track). Returns segments with start/stop seconds. */
export async function sttFile(audio: Buffer, contentType: "audio/wav" | "audio/ogg" | "audio/pcm", language = "en") {
  const url = `${env.gradiumBase}/speech/asr?json_config=${encodeURIComponent(JSON.stringify({ language }))}`;
  const r = await fetch(url, {
    method: "POST",
    headers: { "x-api-key": env.gradiumKey, "content-type": contentType },
    body: new Uint8Array(audio),
    redirect: "follow",
    signal: AbortSignal.timeout(120_000),
  });
  if (!r.ok) throw new Error(`Gradium STT HTTP ${r.status}`);
  const segs: { t: number; end?: number; text: string }[] = [];
  for (const line of (await r.text()).split("\n")) {
    if (!line.trim()) continue;
    const m = JSON.parse(line);
    if (m.type === "text") segs.push({ t: m.start_s ?? 0, text: m.text });
    else if (m.type === "end_text" && segs.length) segs[segs.length - 1].end = m.stop_s;
  }
  return segs;
}
