import { z } from "zod";
import { route, apiUser, body, json } from "@/lib/http";
import { q } from "@/lib/db";
import { rateLimit } from "@/lib/ratelimit";
import { ensureOnboarding, normalizeLinkedin } from "@/lib/onboarding";
import { extractProfile } from "@/lib/ai/onboarding";

/** Pre-fills the profile step from a LinkedIn URL (Tavily extract + Gemini). Failure returns ok:false so the form stays manual. */
export const POST = route(async (req) => {
  const user = await apiUser(req, "tester");
  await rateLimit(`onboard-extract:${user.id}`, 6, 600);
  const { linkedin_url } = await body(req, z.object({ linkedin_url: z.string().trim().max(300) }), 2000);
  const url = normalizeLinkedin(linkedin_url);
  if (!url) return json({ ok: false, error: "That doesn't look like a LinkedIn profile link (linkedin.com/in/your-name). You can fill in the fields yourself." });
  await ensureOnboarding(user);
  const p = await extractProfile(url);
  await q("UPDATE tester_onboarding SET extraction = $2, updated_at = now() WHERE user_id = $1", [user.id, p ? "ok" : "failed"]);
  if (!p) return json({ ok: false, error: "We couldn't read that profile (LinkedIn often blocks this). No problem: fill in the fields yourself." });
  return json({ ok: true, ...p });
});
