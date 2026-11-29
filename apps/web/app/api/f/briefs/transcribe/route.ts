import { route, apiUser, json, HttpError } from "@/lib/http";
import { rateLimit } from "@/lib/ratelimit";
import { sttFile } from "@/lib/gradium";

export const maxDuration = 60;

/** Gradium returns nothing for raw audio/pcm but handles WAV, so wrap the 24 kHz mono PCM16 in a WAV header. */
function wav(pcm: Buffer, rate = 24000): Buffer {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVE", 8); h.write("fmt ", 12); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
const MAX_BYTES = 9_000_000; // about 3 minutes of 24 kHz PCM16

/** Raw PCM16 mono 24 kHz from the browser -> Gradium speech-to-text. Any failure tells the client to fall back to typing. */
export const POST = route(async (req) => {
  const user = await apiUser(req, "founder");
  await rateLimit(`transcribe:${user.id}`, 20, 3600);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES) throw new HttpError(413, "Recording too long (3 minutes max). Type it instead or record a shorter one.");
  const buf = Buffer.from(await req.arrayBuffer());
  if (buf.length < 4800) throw new HttpError(400, "That recording was empty. Try again or type it.");
  if (buf.length > MAX_BYTES) throw new HttpError(413, "Recording too long");
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const segs = await sttFile(wav(buf), "audio/wav", "en");
      const text = segs.map((s) => s.text).join(" ").replace(/\s+/g, " ").trim();
      if (text) return json({ text });
      break;
    } catch (e) {
      if (attempt) console.error("[transcribe] failed:", e instanceof Error ? e.message : e);
    }
  }
  return json({ error: "We couldn't transcribe that. Please type it instead.", fallback: true }, 502);
});
