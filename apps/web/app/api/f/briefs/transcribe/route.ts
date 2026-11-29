import { route, apiUser, json, HttpError } from "@/lib/http";
import { rateLimit } from "@/lib/ratelimit";
import { sttFile } from "@/lib/gradium";

export const maxDuration = 60;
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
      const segs = await sttFile(buf, "audio/pcm", "en");
      const text = segs.map((s) => s.text).join(" ").replace(/\s+/g, " ").trim();
      if (text) return json({ text });
      break;
    } catch (e) {
      if (attempt) console.error("[transcribe] failed:", e instanceof Error ? e.message : e);
    }
  }
  return json({ error: "We couldn't transcribe that. Please type it instead.", fallback: true }, 502);
});
