import { route, apiUser, uuidParam, json, HttpError } from "@/lib/http";
import { q } from "@/lib/db";
import { ownSession } from "@/lib/live";
import { rawBody } from "@/lib/live-api";
import { storage } from "@/lib/storage";

type Ctx = { params: Promise<{ id: string }> };
const MAX_CHUNK = 12 * 1024 * 1024;
const MAX_TOTAL = 200 * 1024 * 1024;

/** Append one MediaRecorder chunk (D19: through the storage module only). Chunks arrive in order; offset makes retries idempotent. */
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "tester");
  const s = await ownSession(uuidParam((await params).id), user.id);
  if (s.status !== "live") throw new HttpError(409, "Recording is only accepted while the test is live");
  if (s.consent?.recording !== true) throw new HttpError(403, "No recording consent");
  const ct = (req.headers.get("content-type") ?? "").split(";")[0].trim();
  if (ct !== "video/webm" && ct !== "audio/webm") throw new HttpError(415, "Only webm recordings are accepted");
  const part = Number(req.nextUrl.searchParams.get("part"));
  const offset = Number(req.nextUrl.searchParams.get("offset"));
  if (!Number.isInteger(part) || part < 1 || part > 20 || !Number.isInteger(offset) || offset < 0) throw new HttpError(400, "Bad part or offset");
  const data = await rawBody(req, MAX_CHUNK);
  if (!data.length) return json({ ok: true, bytes: offset });

  const parts = [...(s.recording_parts ?? [])];
  if (part > parts.length + 1) throw new HttpError(409, "Unknown part");
  if (part === parts.length + 1) parts.push({ key: part === 1 ? `sessions/${s.id}.webm` : `sessions/${s.id}.p${part}.webm`, bytes: 0, mime: ct });
  const cur = parts[part - 1];
  if (offset + data.length === cur.bytes) return json({ ok: true, bytes: cur.bytes, duplicate: true });
  if (offset !== cur.bytes) return json({ error: "Out of order", expected: cur.bytes }, 409);
  if (s.recording_bytes + data.length > MAX_TOTAL) throw new HttpError(413, "Recording limit reached (200 MB)");

  await storage().append(cur.key, data);
  cur.bytes += data.length;
  await q(
    `UPDATE sessions SET recording_parts = $2, recording_bytes = recording_bytes + $3,
       recording_key = COALESCE(recording_key, $4), recording_mime = COALESCE(recording_mime, $5), recording_deleted = false
     WHERE id = $1`,
    [s.id, JSON.stringify(parts), data.length, parts[0].key, parts[0].mime],
  );
  return json({ ok: true, bytes: cur.bytes });
});
