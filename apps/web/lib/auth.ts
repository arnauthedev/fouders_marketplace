import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { one, q } from "./db";
import { hmac, safeEqual, sha256, randomToken } from "./crypto";
import { env } from "./env";

export type Role = "founder" | "tester";
export type SessionUser = { id: string; email: string; name: string; role: Role; channel: string; phone_verified: boolean };

export const COOKIE = "alpha_session";
const MAX_AGE_S = 60 * 60 * 24 * 14;

// Cookie format (also verified by server/ws.mjs): base64url(JSON{uid,role,exp}).hmac
export function signSession(uid: string, role: Role): string {
  const body = Buffer.from(JSON.stringify({ uid, role, exp: Math.floor(Date.now() / 1000) + MAX_AGE_S })).toString("base64url");
  return `${body}.${hmac(body, "session")}`;
}
export function verifySession(token: string | undefined): { uid: string; role: Role } | null {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig || !safeEqual(sig, hmac(body, "session"))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (typeof p.uid !== "string" || p.exp < Date.now() / 1000) return null;
    return { uid: p.uid, role: p.role };
  } catch {
    return null;
  }
}

export async function setSessionCookie(uid: string, role: Role) {
  (await cookies()).set(COOKIE, signSession(uid, role), {
    httpOnly: true,
    sameSite: "lax",
    secure: env.appUrl.startsWith("https://"),
    path: "/",
    maxAge: MAX_AGE_S,
  });
}
export async function clearSessionCookie() {
  (await cookies()).delete(COOKIE);
}

export async function currentUser(): Promise<SessionUser | null> {
  const s = verifySession((await cookies()).get(COOKIE)?.value);
  if (!s) return null;
  return one<SessionUser>(
    "SELECT id, email, name, role, channel, phone_verified FROM users WHERE id = $1",
    [s.uid],
  );
}

/** For pages: redirect to login if not signed in with the right role. */
export async function requirePageUser(role?: Role, next = "/"): Promise<SessionUser> {
  const u = await currentUser();
  if (!u) redirect(`/login?role=${role ?? "tester"}&next=${encodeURIComponent(next)}`);
  if (role && u.role !== role) redirect(u.role === "founder" ? "/f" : "/t");
  return u;
}

// ---- Magic links (D27) ----
const TOKEN_TTL_MIN = 15;

export async function createLoginToken(email: string, role: Role, channel: string, nextPath: string): Promise<string> {
  const token = randomToken(32);
  await q(
    `INSERT INTO login_tokens (token_hash, email, role, channel, next_path, expires_at)
     VALUES ($1, $2, $3, $4, $5, now() + ($6 || ' minutes')::interval)`,
    [sha256(token), email, role, channel, nextPath, String(TOKEN_TTL_MIN)],
  );
  return `${env.appUrl}/api/auth/callback?token=${encodeURIComponent(token)}`;
}

/** Consumes a token once; creates the user on first login. */
export async function consumeLoginToken(token: string): Promise<{ user: SessionUser; next: string; isNew: boolean } | null> {
  const row = await one<{ email: string; role: Role; channel: string; next_path: string }>(
    `UPDATE login_tokens SET used_at = now()
     WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
     RETURNING email, role, channel, next_path`,
    [sha256(token)],
  );
  if (!row) return null;
  let user = await one<SessionUser>("SELECT id, email, name, role, channel, phone_verified FROM users WHERE email = $1", [row.email]);
  let isNew = false;
  if (!user) {
    isNew = true;
    const name = row.email.split("@")[0].replace(/[._-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 60);
    user = await one<SessionUser>(
      `INSERT INTO users (email, name, role, channel) VALUES ($1, $2, $3, $4)
       RETURNING id, email, name, role, channel, phone_verified`,
      [row.email, name, row.role, row.channel],
    );
    if (row.role === "tester") await q("INSERT INTO tester_profiles (user_id) VALUES ($1) ON CONFLICT DO NOTHING", [user!.id]);
  }
  return { user: user!, next: row.next_path, isNew };
}

/** Only allow same-site relative redirects. */
export function safeNext(next: string | null | undefined, fallback: string): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return fallback;
  return next.slice(0, 300);
}
