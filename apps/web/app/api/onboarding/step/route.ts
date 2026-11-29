import { z } from "zod";
import { after } from "next/server";
import { route, apiUser, body, json, HttpError } from "@/lib/http";
import { q, tx } from "@/lib/db";
import { rateLimit } from "@/lib/ratelimit";
import { tagDomains, scoreSample } from "@/lib/ai/onboarding";
import { ensureOnboarding, Schemas, stepRank, nameOk, type Step } from "@/lib/onboarding";

const Body = z.object({ step: z.enum(["profile", "confirm", "tools", "prefs", "consent", "sample"]), data: z.unknown() });
const NEXT: Record<string, Step> = { profile: "confirm", confirm: "tools", tools: "prefs", prefs: "consent", consent: "sample", sample: "done" };

/** Saves one onboarding step and returns where to go next. Own row only; steps cannot be skipped. */
export const POST = route(async (req) => {
  const user = await apiUser(req, "tester");
  await rateLimit(`onboard:${user.id}`, 60, 600);
  const { step, data } = await body(req, Body, 20_000);
  const ob = await ensureOnboarding(user);
  if (ob.status === "waitlisted") return json({ redirect: "/waitlist" });
  if (ob.status === "opted_out") throw new HttpError(403, "You opted out of Alpha");
  if (stepRank(step) > stepRank(ob.step)) throw new HttpError(409, "Finish the earlier steps first");
  await q("UPDATE tester_onboarding SET status = 'onboarding' WHERE user_id = $1 AND status = 'invited'", [user.id]);
  const advance = async (to: Step) => {
    if (stepRank(to) > stepRank(ob.step)) await q("UPDATE tester_onboarding SET step = $2, updated_at = now() WHERE user_id = $1", [user.id, to]);
  };

  switch (step) {
    case "profile": {
      const d = Schemas.profile.parse(data);
      await q("UPDATE users SET name = $2 WHERE id = $1 AND $2 <> ''", [user.id, d.name]);
      await q(
        `UPDATE tester_onboarding SET linkedin_url = $2, role = $3, company = $4, seniority = $5, skills = $6, updated_at = now() WHERE user_id = $1`,
        [user.id, d.linkedin_url, d.role, d.company, d.seniority, d.skills],
      );
      // Automatic eligibility: a real name, an email and a role.
      if (!nameOk(d.name || user.name) || !user.email || d.role.length < 2) {
        await q("UPDATE tester_onboarding SET status = 'waitlisted', updated_at = now() WHERE user_id = $1", [user.id]);
        return json({ redirect: "/waitlist" });
      }
      // Domain tag runs after the response; a failure leaves domains empty and never blocks.
      after(async () => {
        const domains = await tagDomains({ role: d.role, company: d.company, skills: d.skills, focus: "" });
        if (domains?.length) await q("UPDATE tester_onboarding SET domains = $2 WHERE user_id = $1", [user.id, domains]);
      });
      await advance("confirm");
      return json({ next: "confirm" });
    }
    case "confirm": {
      const d = Schemas.confirm.parse(data);
      await q("UPDATE tester_onboarding SET role = $2, domain_focus = $3, updated_at = now() WHERE user_id = $1", [user.id, d.role, d.domain_focus]);
      await advance("tools");
      return json({ next: "tools" });
    }
    case "tools": {
      const d = Schemas.tools.parse(data);
      await q("UPDATE tester_onboarding SET tools = $2, pain_points = $3, updated_at = now() WHERE user_id = $1", [user.id, d.tools, d.pain_points]);
      await advance("prefs");
      return json({ next: "prefs" });
    }
    case "prefs": {
      const d = Schemas.prefs.parse(data);
      await q(
        "UPDATE tester_onboarding SET categories = $2, hours_per_week = $3, formats = $4, timezone = $5, updated_at = now() WHERE user_id = $1",
        [user.id, d.categories, d.hours_per_week, d.formats, d.timezone],
      );
      await advance("consent");
      return json({ next: "consent" });
    }
    case "consent": {
      Schemas.consent.parse(data);
      await q(
        `INSERT INTO tester_consents (user_id, type) SELECT $1, t FROM unnest($2::text[]) AS t ON CONFLICT (user_id, type) DO NOTHING`,
        [user.id, ["recording", "confidentiality", "data_sharing", "rewards"]],
      );
      await advance("sample");
      return json({ next: "sample" });
    }
    case "sample": {
      const d = Schemas.sample.parse(data);
      await q(
        `INSERT INTO tester_sample_tasks (user_id, response) VALUES ($1, $2)
         ON CONFLICT (user_id) DO UPDATE SET response = EXCLUDED.response, score = NULL, score_reason = ''`,
        [user.id, d.response],
      );
      await finishOnboarding(user.id);
      after(async () => {
        const r = await scoreSample(d.response);
        if (r) await q("UPDATE tester_sample_tasks SET score = $2, score_reason = $3 WHERE user_id = $1", [user.id, r.score, r.reason]);
      });
      return json({ redirect: "/done" });
    }
  }
});

/** Status becomes active and the tester enters the existing matching pool (tester_profiles). */
async function finishOnboarding(userId: string) {
  await tx(async (c) => {
    await c.query("UPDATE tester_onboarding SET status = 'active', step = 'done', updated_at = now() WHERE user_id = $1", [userId]);
    await c.query(
      `INSERT INTO tester_profiles (user_id, skills, interests, hours_per_week, bio, onboarded_at, embedding, updated_at)
       SELECT user_id, skills, categories, hours_per_week, left(role || CASE WHEN company <> '' THEN ' at ' || company ELSE '' END, 400), now(), NULL, now()
       FROM tester_onboarding WHERE user_id = $1
       ON CONFLICT (user_id) DO UPDATE SET skills = EXCLUDED.skills, interests = EXCLUDED.interests, hours_per_week = EXCLUDED.hours_per_week,
         bio = CASE WHEN tester_profiles.bio = '' THEN EXCLUDED.bio ELSE tester_profiles.bio END,
         onboarded_at = COALESCE(tester_profiles.onboarded_at, now()), embedding = NULL, updated_at = now()`,
      [userId],
    );
  });
}
