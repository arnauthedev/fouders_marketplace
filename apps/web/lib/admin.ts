import "server-only";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { hmac, safeEqual, sha256 } from "./crypto";
import { env } from "./env";
import { HttpError, assertSameOrigin } from "./http";

// Simple shared-password admin gate (D33) for /admin/*. The password lives in ADMIN_PASSWORD; no password set = admin disabled.
export const ADMIN_COOKIE = "alpha_admin";
const TTL_S = 60 * 60 * 12;

export const passwordOk = (given: string) => !!env.adminPassword && safeEqual(sha256(given), sha256(env.adminPassword));
export function signAdmin(): string {
  const exp = String(Math.floor(Date.now() / 1000) + TTL_S);
  return `${exp}.${hmac(exp, "admin")}`;
}
function valid(token: string | undefined): boolean {
  if (!token || !env.adminPassword) return false;
  const [exp, sig] = token.split(".");
  return !!exp && !!sig && Number(exp) > Date.now() / 1000 && safeEqual(sig, hmac(exp, "admin"));
}
export async function isAdmin(): Promise<boolean> {
  return valid((await cookies()).get(ADMIN_COOKIE)?.value);
}
/** For admin API routes: same-origin plus a valid admin cookie. */
export async function assertAdmin(req: NextRequest) {
  assertSameOrigin(req);
  if (!(await isAdmin())) throw new HttpError(401, "Admin sign-in required");
}
