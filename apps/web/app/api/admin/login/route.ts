import { z } from "zod";
import { cookies } from "next/headers";
import { route, json, body, assertSameOrigin, HttpError } from "@/lib/http";
import { rateLimit, clientIp } from "@/lib/ratelimit";
import { ADMIN_COOKIE, passwordOk, signAdmin } from "@/lib/admin";
import { env } from "@/lib/env";

export const POST = route(async (req) => {
  assertSameOrigin(req);
  if (!env.adminPassword) throw new HttpError(503, "Admin is disabled: set ADMIN_PASSWORD");
  await rateLimit(`admin-login:${clientIp(req.headers)}`, 8, 600);
  const { password } = await body(req, z.object({ password: z.string().max(200) }), 1000);
  if (!passwordOk(password)) throw new HttpError(401, "Wrong password");
  (await cookies()).set(ADMIN_COOKIE, signAdmin(), { httpOnly: true, sameSite: "strict", secure: env.appUrl.startsWith("https://"), path: "/", maxAge: 60 * 60 * 12 });
  return json({ ok: true });
});
