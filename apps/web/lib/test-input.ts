import "server-only";
import { z } from "zod";

// One schema for creating (POST /api/f/tests) and editing (PATCH /api/f/tests/:id) a test.
export const httpUrl = z.string().trim().max(500).refine((s) => /^https?:\/\//i.test(s), "Must start with http(s)://");
export const StepInput = z.object({
  id: z.string().uuid().optional(),
  label: z.string().trim().min(2).max(80),
  description: z.string().trim().max(240).default(""),
  credits: z.number().int().min(0).max(1000),
  verification: z.enum(["recording", "sdk"]),
  sdk_event: z.string().regex(/^[a-z][a-z0-9_]{1,40}$/, "SDK event ids are snake_case, e.g. imported_note"),
  day_offset: z.number().int().min(0).max(13).default(0),
});
export const TestInput = z.object({
  product_id: z.string().uuid().nullable().default(null),
  title: z.string().trim().min(2).max(80),
  product_name: z.string().trim().min(1).max(60),
  product_url: httpUrl,
  summary: z.string().trim().max(900).default(""),
  tester_profile: z.string().trim().max(400).default(""),
  learning_goals: z.array(z.string().trim().max(160)).max(5).default([]),
  research: z.object({ note: z.string().max(500).default(""), competitors: z.array(z.string().max(60)).max(6).default([]), sources: z.array(z.object({ title: z.string().max(140), url: httpUrl })).max(8).default([]) }).default({ note: "", competitors: [], sources: [] }),
  category: z.string().trim().max(40).default("general"),
  platform: z.enum(["web", "ios", "android", "desktop"]).default("web"),
  join_options: z.array(z.object({ kind: z.enum(["web", "testflight", "play", "download"]), url: httpUrl })).max(4),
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
  steps: z.array(StepInput).min(1).max(12),
  /** false = save as draft (not visible to testers). */
  publish: z.boolean().default(true),
});
export type TestInputT = z.infer<typeof TestInput>;
