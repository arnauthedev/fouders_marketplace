import { NextResponse, type NextRequest } from "next/server";
import { safeEqual, sha256 } from "@/lib/crypto";
import { env } from "@/lib/env";
import { runSourcingCron } from "@/lib/sourcing";
import { runMatchCron } from "@/lib/engine/lifecycle";

// Daily job: at most one reminder after 3 days; deletes non-responders' data after 14 days. Idempotent, so it is safe to call more often.
export async function POST(req: NextRequest) {
  const secret = env.cronSecret;
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  if (!secret || !safeEqual(sha256(given), sha256(secret))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ ...(await runSourcingCron()), matching: await runMatchCron() });
}
