import { NextResponse, type NextRequest } from "next/server";
import { clearSessionCookie } from "@/lib/auth";
import { assertSameOrigin } from "@/lib/http";
import { env } from "@/lib/env";

export async function POST(req: NextRequest) {
  try { assertSameOrigin(req); } catch { return new NextResponse("Forbidden", { status: 403 }); }
  await clearSessionCookie();
  return NextResponse.redirect(`${env.appUrl}/`, 303);
}
