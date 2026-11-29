import { NextResponse, type NextRequest } from "next/server";

// Channel tags (SPEC §5, judging): every sign-up link carries ?ch=<channel> (or utm_source).
// We remember the first channel in a cookie so sign-ups are attributed even after navigation.
export function proxy(req: NextRequest) {
  const ch = req.nextUrl.searchParams.get("src") ?? req.nextUrl.searchParams.get("ch") ?? req.nextUrl.searchParams.get("utm_source");
  const res = NextResponse.next();
  const invite = req.nextUrl.pathname.startsWith("/invite/");
  if (invite || (ch && !req.cookies.get("alpha_ch"))) {
    const clean = (invite ? "outbound-email" : ch!).toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40);
    if (clean) res.cookies.set("alpha_ch", clean, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  }
  return res;
}
export const config = { matcher: ["/((?!_next|api|sdk.js|favicon.ico).*)"] };
