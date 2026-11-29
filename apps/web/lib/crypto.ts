import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual, hkdfSync } from "node:crypto";
import { env } from "./env";

const b64u = (b: Buffer) => b.toString("base64url");

export function sha256(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}
export function hmac(data: string, purpose = "session"): string {
  return b64u(createHmac("sha256", deriveKey(purpose)).update(data).digest());
}
export function safeEqual(a: string, b: string): boolean {
  const A = Buffer.from(a), B = Buffer.from(b);
  return A.length === B.length && timingSafeEqual(A, B);
}
export function randomToken(bytes = 32): string {
  return b64u(randomBytes(bytes));
}
function deriveKey(purpose: string): Buffer {
  return Buffer.from(hkdfSync("sha256", env.sessionSecret, "alpha", purpose, 32));
}
/** Pseudonymous tester id for analytics (ClickHouse never sees raw user ids). */
export function testerHash(userId: string): string {
  return hmac(userId, "tester-hash").slice(0, 22);
}

// AES-256-GCM for personal data at rest (payout details, D26).
export function encryptJson(value: unknown): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", deriveKey("pii"), iv);
  const enc = Buffer.concat([c.update(JSON.stringify(value), "utf8"), c.final()]);
  return ["v1", b64u(iv), b64u(c.getAuthTag()), b64u(enc)].join(".");
}
export function decryptJson<T = unknown>(blob: string | null | undefined): T | null {
  if (!blob) return null;
  const [v, iv, tag, data] = blob.split(".");
  if (v !== "v1") return null;
  const d = createDecipheriv("aes-256-gcm", deriveKey("pii"), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8")) as T;
}
