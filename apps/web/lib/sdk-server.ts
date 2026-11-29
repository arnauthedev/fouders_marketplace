import "server-only";
import { createHash } from "node:crypto";
import { one } from "./db";
import { hmac, testerHash } from "./crypto";
import { isUuid } from "./http";

// Server side of the public SDK endpoints (/api/ingest, /api/sdk/variant).
// These are called from founders' sites: no cookies, CORS *, everything derived server-side from the sdk_key.

export const CORS_HEADERS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "content-type",
  "access-control-max-age": "86400",
};

export const SDK_KEY_RE = /^pk_[A-Za-z0-9_-]{4,80}$/; // randomToken() is base64url, so keys can contain "-"

export type SdkProduct = { id: string; founder_id: string; is_sample: boolean; latest_test_id: string | null };

export async function productByKey(key: string): Promise<SdkProduct | null> {
  if (!SDK_KEY_RE.test(key)) return null;
  return one<SdkProduct>(
    `SELECT p.id, p.founder_id, p.is_sample,
       (SELECT t.id FROM tests t WHERE t.product_id = p.id
        ORDER BY (t.status = 'live') DESC, t.published_at DESC NULLS LAST, t.created_at DESC LIMIT 1) AS latest_test_id
     FROM products p WHERE p.sdk_key = $1`,
    [key],
  );
}

export type SdkSession = { id: string; test_id: string; tester_id: string; is_sample: boolean };

/** An alpha_session id is honoured only if it belongs to a test of this product and is still open. */
export async function validSession(productId: string, sessionId: string | undefined | null): Promise<SdkSession | null> {
  if (!sessionId || !isUuid(sessionId)) return null;
  return one<SdkSession>(
    `SELECT s.id, s.test_id, s.tester_id, s.is_sample FROM sessions s JOIN tests t ON t.id = s.test_id
     WHERE s.id = $1 AND t.product_id = $2 AND s.status IN ('joined', 'live', 'feedback')`,
    [sessionId, productId],
  );
}

/** Pseudonymous user id for ClickHouse: the tester hash for Alpha testers, else a per-product hash of the SDK uid. */
export function userHash(productId: string, uid: string, session: SdkSession | null): string {
  return session ? testerHash(session.tester_id) : hmac(`${productId}:${uid}`, "sdk-user").slice(0, 22);
}

/**
 * Deterministic, sticky assignment (D22): hash(user + experiment key) → bucket.
 * With two variants this is a 50/50 split. Testers are keyed by their Alpha account so the
 * variant survives device changes; real users by the SDK uid.
 */
export function assignVariant(assignKey: string, experimentKey: string, variants: string[]): string {
  const h = createHash("sha256").update(`${assignKey}:${experimentKey}`).digest();
  return variants[h.readUInt32BE(0) % variants.length];
}
export const assignKeyFor = (uid: string, session: SdkSession | null) => (session ? `tester:${session.tester_id}` : `uid:${uid}`);

export function countryFrom(headers: Headers): string {
  const c = headers.get("cf-ipcountry") ?? headers.get("x-vercel-ip-country") ?? headers.get("x-country") ?? "";
  return /^[A-Za-z]{2}$/.test(c) ? c.toUpperCase() : "";
}

/** Reads a small JSON body sent as text/plain or application/json, with a hard size cap. */
export async function readSmallJson(req: Request, maxBytes: number): Promise<unknown> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > maxBytes) throw Object.assign(new Error("too large"), { status: 413 });
  const text = await req.text();
  if (text.length > maxBytes) throw Object.assign(new Error("too large"), { status: 413 });
  try {
    return JSON.parse(text);
  } catch {
    throw Object.assign(new Error("invalid json"), { status: 400 });
  }
}

export function sdkJson(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...CORS_HEADERS, "content-type": "application/json", "cache-control": "no-store" } });
}
