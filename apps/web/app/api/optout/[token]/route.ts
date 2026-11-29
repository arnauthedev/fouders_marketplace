import { NextResponse, type NextRequest } from "next/server";
import { optOut, readToken } from "@/lib/sourcing";
import { env } from "@/lib/env";

// One-click opt-out. Authenticated by the signed token itself, so no cookie or Origin is needed (mail clients POST here for List-Unsubscribe).
export async function POST(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const id = readToken("optout", token);
  if (!id) return NextResponse.json({ error: "Invalid link" }, { status: 404 });
  await optOut(id);
  const browser = (req.headers.get("accept") ?? "").includes("text/html");
  return browser ? NextResponse.redirect(`${env.appUrl}/optout/${encodeURIComponent(token)}?done=1`, 303) : NextResponse.json({ ok: true });
}
