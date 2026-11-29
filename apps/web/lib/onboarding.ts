import "server-only";
import { z } from "zod";
import { one, q } from "./db";
import type { SessionUser } from "./auth";

// Tester onboarding (D33): state, options and per-step validation. Everything is scoped by user_id.

export const STEPS = ["profile", "confirm", "tools", "prefs", "consent", "sample", "done"] as const;
export type Step = (typeof STEPS)[number];
export const stepRank = (s: Step) => STEPS.indexOf(s);

export { TOOLS, CATEGORIES, FORMATS, SENIORITY } from "./onboarding-options";

export type Onboarding = {
  user_id: string; status: string; step: Step; source: string; linkedin_url: string; role: string; company: string; seniority: string;
  skills: string[]; domains: string[]; domain_focus: string; extraction: string; tools: string[]; pain_points: string[]; categories: string[];
  hours_per_week: number; formats: string[]; timezone: string; invite_candidate_id: string | null;
};

const COLS = `user_id, status, step, source, linkedin_url, role, company, seniority, skills, domains, domain_focus, extraction, tools, pain_points,
  categories, hours_per_week, formats, timezone, invite_candidate_id`;

export const getOnboarding = (userId: string) => one<Onboarding>(`SELECT ${COLS} FROM tester_onboarding WHERE user_id = $1`, [userId]);

/** Creates the onboarding row on first visit. Source = the first ?src= the visitor arrived with (stored on users.channel). */
export async function ensureOnboarding(user: SessionUser): Promise<Onboarding> {
  await q(
    `INSERT INTO tester_onboarding (user_id, source) VALUES ($1, $2) ON CONFLICT (user_id) DO NOTHING`,
    [user.id, user.channel || "direct"],
  );
  return (await getOnboarding(user.id))!;
}

const text = (max: number) => z.string().trim().max(max);
const list = (maxItems: number, maxLen: number) =>
  z.array(text(maxLen).min(1)).max(maxItems).transform((a) => [...new Set(a.map((s) => s.trim()))]);

/** Returns a clean https://www.linkedin.com/in/<handle> URL, or null if the input is not a LinkedIn profile link. */
export function normalizeLinkedin(v: string): string | null {
  try {
    const u = new URL(/^https?:\/\//i.test(v.trim()) ? v.trim() : `https://${v.trim()}`);
    if (!/^(www\.|[a-z]{2}\.)?linkedin\.com$/i.test(u.hostname)) return null;
    const m = u.pathname.match(/^\/in\/([^/]+)/i);
    return m ? `https://www.linkedin.com/in/${m[1].slice(0, 120)}` : null;
  } catch {
    return null;
  }
}
const linkedinUrl = z
  .string()
  .trim()
  .max(300)
  .refine((v) => v === "" || normalizeLinkedin(v) !== null, "Use your profile link, like linkedin.com/in/your-name")
  .transform((v) => (v === "" ? "" : normalizeLinkedin(v)!));

export const Schemas = {
  profile: z.object({
    linkedin_url: linkedinUrl,
    name: text(80),
    role: text(100),
    company: text(100),
    seniority: text(40),
    skills: list(15, 40),
  }),
  confirm: z.object({ role: text(100).min(2, "Add your current role"), domain_focus: text(120) }),
  tools: z.object({
    tools: list(20, 40).refine((a) => a.length >= 1, "Pick at least one tool"),
    pain_points: list(2, 600).refine((a) => a.length >= 1 && a.every((s) => s.length >= 15), "Tell us a little more (at least a sentence)"),
  }),
  prefs: z.object({
    categories: list(8, 40).refine((a) => a.length >= 1, "Pick at least one category"),
    hours_per_week: z.number().int().min(1).max(40),
    formats: z.array(z.enum(["interview", "usability", "sdk"])).min(1, "Pick at least one format"),
    timezone: text(60).refine((tz) => (Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf("timeZone").includes(tz) || tz === "UTC", "Choose a time zone from the list"),
  }),
  consent: z.object({
    recording: z.literal(true, { error: "Required" }),
    confidentiality: z.literal(true, { error: "Required" }),
    data_sharing: z.literal(true, { error: "Required" }),
    rewards: z.literal(true, { error: "Required" }),
  }),
  sample: z.object({ response: text(4000).min(40, "Write at least a few sentences (40 characters)") }),
};

export const nameOk = (n: string) => n.trim().length >= 2 && /\p{L}/u.test(n);
