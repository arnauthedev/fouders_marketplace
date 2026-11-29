import { NextResponse, type NextRequest } from "next/server";
import { consumeLoginToken, setSessionCookie, safeNext } from "@/lib/auth";
import { trackEvent } from "@/lib/ch";
import { testerHash } from "@/lib/crypto";
import { env } from "@/lib/env";

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token") ?? "";
  const base = env.appUrl;
  if (!token || token.length > 100) return NextResponse.redirect(`${base}/login?error=invalid`);
  const res = await consumeLoginToken(token);
  if (!res) return NextResponse.redirect(`${base}/login?error=expired`);
  await setSessionCookie(res.user.id, res.user.role);
  if (res.isNew) {
    trackEvent({ test_id: "", source: "app", type: "signup", name: res.user.role, tester_id_hash: testerHash(res.user.id), props: { channel: res.user.channel } });
  }
  let dest = res.next;
  if (res.isNew && res.user.role === "tester" && !dest.startsWith("/t/tests/")) dest = "/t/start";
  if (res.isNew && res.user.role === "founder" && dest === "/f") dest = "/f/tests/new";
  // Defence in depth: the destination was checked when the link was made; check again and pin it to our origin.
  dest = safeNext(dest, res.user.role === "founder" ? "/f" : "/t");
  const target = new URL(dest, base);
  return NextResponse.redirect(target.origin === new URL(base).origin ? target : new URL("/", base));
}
