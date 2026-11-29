import type { NextRequest } from "next/server";
import { route, apiUser, uuidParam, HttpError, json } from "@/lib/http";
import { one, q } from "@/lib/db";
import { storage } from "@/lib/storage";

// Private recording stream (D19, AGENTS rule 11): only the founder of the test or the tester who made it.
type Ctx = { params: Promise<{ sessionId: string }> };

async function load(req: NextRequest, sessionId: string) {
  const user = await apiUser(req);
  const s = await one<{ recording_key: string | null; recording_mime: string | null; recording_deleted: boolean; tester_id: string; founder_id: string }>(
    `SELECT s.recording_key, s.recording_mime, s.recording_deleted, s.tester_id, t.founder_id
     FROM sessions s JOIN tests t ON t.id = s.test_id WHERE s.id = $1`,
    [sessionId],
  );
  if (!s || (s.tester_id !== user.id && s.founder_id !== user.id)) throw new HttpError(404, "Not found");
  return { user, s };
}

export const GET = route<Ctx>(async (req, { params }) => {
  const id = uuidParam((await params).sessionId);
  const { s } = await load(req, id);
  if (!s.recording_key || s.recording_deleted) throw new HttpError(404, "No recording");
  const st = storage();
  const size = await st.size(s.recording_key).catch(() => 0);
  if (!size) throw new HttpError(404, "No recording");
  const headers: Record<string, string> = {
    "content-type": s.recording_mime ?? "video/webm",
    "accept-ranges": "bytes",
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff",
  };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (m) {
    const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start >= size || start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    const { stream } = await st.getStream(s.recording_key, { start, end });
    return new Response(stream, { status: 206, headers: { ...headers, "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1) } });
  }
  const { stream } = await st.getStream(s.recording_key);
  return new Response(stream, { headers: { ...headers, "content-length": String(size) } });
});

/** Testers can delete their own recording (FLOWS.md rules). */
export const DELETE = route<Ctx>(async (req, { params }) => {
  const id = uuidParam((await params).sessionId);
  const { user, s } = await load(req, id);
  if (s.tester_id !== user.id) throw new HttpError(403, "Only the tester who made a recording can delete it");
  if (s.recording_key) await storage().delete(s.recording_key);
  await q("UPDATE sessions SET recording_deleted = true WHERE id = $1", [id]);
  return json({ ok: true });
});
