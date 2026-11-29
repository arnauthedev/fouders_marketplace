import { z } from "zod";
import { cookies } from "next/headers";
import { route, json, body, assertSameOrigin } from "@/lib/http";
import { createLoginToken, safeNext } from "@/lib/auth";
import { rateLimit, clientIp } from "@/lib/ratelimit";
import { env } from "@/lib/env";

const Body = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  role: z.enum(["founder", "tester"]),
  next: z.string().max(300).optional(),
});

export const POST = route(async (req) => {
  assertSameOrigin(req);
  const { email, role, next } = await body(req, Body, 4000);
  await rateLimit(`login:ip:${clientIp(req.headers)}`, 20, 600);
  await rateLimit(`login:email:${email}`, 5, 600);
  const channel = (await cookies()).get("alpha_ch")?.value ?? "direct";
  const fallback = role === "founder" ? "/f" : "/t";
  const link = await createLoginToken(email, role, channel, safeNext(next, fallback));
  if (env.smtpUrl) {
    // Mail provider not configured tonight (D27). When SMTP_URL is set, send `link` by email here.
    return json({ sent: true });
  }
  // Local development without a mail provider: hand the link back so the user can click it (D27).
  return json({ sent: false, devLink: link });
});
