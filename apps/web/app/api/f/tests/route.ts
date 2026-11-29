import { z } from "zod";
import { route, json, body, apiUser, HttpError } from "@/lib/http";
import { one, tx } from "@/lib/db";
import { randomToken } from "@/lib/crypto";
import { checkProductUrl, honestyRules, honestyAi } from "@/lib/ai/draft";
import { trackEvent } from "@/lib/ch";
import { rateLimit } from "@/lib/ratelimit";

const httpUrl = z.string().trim().max(500).refine((s) => /^https?:\/\//i.test(s), "Must start with http(s)://");
const Step = z.object({
  label: z.string().trim().min(2).max(80),
  description: z.string().trim().max(240).default(""),
  credits: z.number().int().min(0).max(1000),
  verification: z.enum(["recording", "sdk"]),
  sdk_event: z.string().regex(/^[a-z][a-z0-9_]{1,40}$/, "SDK event ids are snake_case, e.g. imported_note"),
  day_offset: z.number().int().min(0).max(13).default(0),
});
const Body = z.object({
  title: z.string().trim().min(2).max(80),
  product_name: z.string().trim().min(1).max(60),
  product_url: httpUrl,
  summary: z.string().trim().max(900).default(""),
  tester_profile: z.string().trim().max(400).default(""),
  learning_goals: z.array(z.string().trim().max(160)).max(5).default([]),
  research: z.object({ note: z.string().max(500).default(""), competitors: z.array(z.string().max(60)).max(6).default([]), sources: z.array(z.object({ title: z.string().max(140), url: httpUrl })).max(8).default([]) }).default({ note: "", competitors: [], sources: [] }),
  category: z.string().trim().max(40).default("general"),
  platform: z.enum(["web", "ios", "android", "desktop"]).default("web"),
  join_options: z.array(z.object({ kind: z.enum(["web", "testflight", "play", "download"]), url: httpUrl })).min(1).max(4),
  target_filters: z.object({
    general: z.boolean().default(false),
    devices: z.array(z.enum(["desktop", "iphone", "android", "ipad", "mac", "windows"])).max(6).default([]),
    languages: z.array(z.string().regex(/^[a-z]{2}$/)).max(8).default([]),
    countries: z.array(z.string().regex(/^[A-Z]{2}$/)).max(20).default([]),
    skills: z.array(z.string().trim().max(30)).max(8).default([]),
  }),
  spots: z.number().int().min(1).max(500),
  budget_cap_credits: z.number().int().min(0).max(1_000_000),
  feedback_pool: z.number().int().min(0).max(1000),
  first_finder_bonus: z.number().int().min(0).max(1000),
  reward_type: z.enum(["cash", "perk", "choice"]),
  perk_description: z.string().trim().max(200).default(""),
  perk_value_eur: z.number().min(0).max(10_000).default(0),
  est_minutes: z.number().int().min(5).max(600),
  days: z.number().int().min(1).max(14),
  cover_image: z.string().max(600).regex(/^https:\/\//).nullable().default(null),
  retest_of: z.string().uuid().nullable().default(null),
  steps: z.array(Step).min(1).max(8),
});

export const POST = route(async (req) => {
  const user = await apiUser(req, "founder");
  const b = await body(req, Body, 40_000);
  await rateLimit(`publish:${user.id}`, 20, 3600);
  try {
    checkProductUrl(b.product_url);
  } catch (e) {
    throw new HttpError(400, e instanceof Error ? e.message : "Invalid link");
  }
  if (new Set(b.steps.map((s) => s.sdk_event)).size !== b.steps.length) throw new HttpError(400, "Each step needs its own SDK event id");
  const honesty = honestyRules({ ...b, steps: b.steps });
  if (!honesty.ok) return json({ error: "Honesty check failed", problems: honesty.problems }, 422);
  const aiProblems = await honestyAi({ ...b, steps: b.steps });
  if (aiProblems.length) return json({ error: "Honesty check failed", problems: aiProblems }, 422);

  if (b.retest_of) {
    const own = await one("SELECT 1 FROM tests WHERE id = $1 AND founder_id = $2", [b.retest_of, user.id]);
    if (!own) throw new HttpError(404, "Original test not found");
  }
  const origin = new URL(b.product_url).origin;

  const testId = await tx(async (c) => {
    let product = (await c.query<{ id: string }>(
      `SELECT id FROM products WHERE founder_id = $1 AND (url = $2 OR url LIKE $3 || '%' OR lower(name) = lower($4)) ORDER BY created_at LIMIT 1`,
      [user.id, b.product_url, origin, b.product_name],
    )).rows[0];
    if (!product) {
      product = (await c.query<{ id: string }>(
        `INSERT INTO products (founder_id, name, url, category, sdk_key) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [user.id, b.product_name, b.product_url, b.category, `pk_${randomToken(12)}`],
      )).rows[0];
    }
    const verification_level = b.steps.some((s) => s.verification === "sdk") ? "sdk" : "recording";
    const t = (await c.query<{ id: string }>(
      `INSERT INTO tests (founder_id, product_id, title, product_url, summary, tester_profile, learning_goals, research, target_filters,
         platform, join_options, spots, budget_cap_credits, feedback_pool, first_finder_bonus, reward_type, perk_description, perk_value_eur,
         verification_level, est_minutes, days, category, cover, embedding, status, retest_of, published_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,'live',$25, now()) RETURNING id`,
      [
        user.id, product.id, b.title, b.product_url, b.summary, b.tester_profile, JSON.stringify(b.learning_goals), JSON.stringify(b.research),
        JSON.stringify(b.target_filters), b.platform, JSON.stringify(b.join_options), b.spots, b.budget_cap_credits, b.feedback_pool,
        b.first_finder_bonus, b.reward_type, b.perk_description, b.perk_value_eur, verification_level, b.est_minutes, b.days, b.category,
        JSON.stringify(b.cover_image ? { image: b.cover_image } : {}), null, b.retest_of, // embedding: computed lazily by lib/matching.ts
      ],
    )).rows[0];
    for (const [i, s] of b.steps.entries()) {
      await c.query(
        `INSERT INTO steps (test_id, ord, label, description, credits, verification, sdk_event, day_offset) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [t.id, i + 1, s.label, s.description, s.credits, s.verification, s.sdk_event, s.day_offset],
      );
    }
    return t.id;
  });
  trackEvent({ test_id: testId, source: "app", type: "test_published", name: b.category, props: { spots: b.spots, reward_type: b.reward_type, steps: b.steps.length } });
  return json({ id: testId, warnings: honesty.warnings });
});
