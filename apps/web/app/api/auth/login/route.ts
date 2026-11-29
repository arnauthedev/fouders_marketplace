import { z } from "zod";
import { cookies } from "next/headers";
import { route, json, body, assertSameOrigin, HttpError } from "@/lib/http";
import { sendLoginEmail } from "@/lib/mail";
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
  // Shared demo accounts (sample data) are used by many visitors: no per-email limit and never emailed.
  const demo = email.endsWith("@sample.alpha-demo.dev");
  await rateLimit(`login:ip:${clientIp(req.headers)}`, 30, 600);
  if (!demo) await rateLimit(`login:email:${email}`, 5, 600);
  const channel = (await cookies()).get("alpha_ch")?.value ?? "direct";
  const fallback = role === "founder" ? "/f" : "/t";
  const link = await createLoginToken(email, role, channel, safeNext(next, fallback));
  if (demo) return json({ sent: false, devLink: link });
  if (env.mailConfigured) {
    try {
      await sendLoginEmail(email, link, role);
    } catch (e) {
      console.error("[login] mail failed:", e instanceof Error ? e.message.slice(0, 160) : e);
      throw new HttpError(502, "We couldn't send the email. Try again in a minute.");
    }
    return json({ sent: true });
  }
  // No mail provider. Locally (or with ALLOW_SCREEN_LOGIN=1) the link is shown on screen (D27).
  // When hosted, only the sample demo accounts get an on-screen link, so nobody can sign in as someone else.
  if (!env.isProd || env.allowScreenLogin) return json({ sent: false, devLink: link });
  throw new HttpError(503, "Email sign-in isn't switched on yet. Try the demo accounts, or come back soon.");
});
