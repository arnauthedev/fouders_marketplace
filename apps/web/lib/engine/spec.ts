import { z } from "zod";
import type { Spec } from "./types.ts";

// Editable target spec (the confirmed contract between founder and engine). Strict on write, lenient on Gemini output via `coerceSpec`.
const t = (n: number) => z.string().trim().max(n);
const strList = (items: number, len: number) => z.array(t(len).min(1)).max(items);
export const SpecSchema = z.object({
  product: z.object({ name: t(100), url: t(300), what: t(600), stage: t(60), platform: t(30) }),
  target: z.object({ role: t(120), domain: t(80), behaviours: strList(8, 120), exclusions: strList(8, 80) }),
  goal: t(600),
  budget: z.object({ total_eur: z.number().min(0).max(100_000).nullable(), timeline_days: z.number().int().min(1).max(60).nullable() }),
  formats: z.array(z.enum(["interview", "usability", "sdk"])).max(3),
  tester_count: z.number().int().min(1).max(200).nullable(),
  reward_eur: z.number().min(1).max(1000).nullable(),
  est_minutes: z.number().int().min(3).max(240).nullable(),
  founder_timezone: t(60),
});

export const emptySpec = (tz = "UTC"): Spec => ({
  product: { name: "", url: "", what: "", stage: "", platform: "web" },
  target: { role: "", domain: "", behaviours: [], exclusions: [] },
  goal: "",
  budget: { total_eur: null, timeline_days: null },
  formats: [],
  tester_count: null,
  reward_eur: null,
  est_minutes: null,
  founder_timezone: tz,
});

/** What must be known before the engine runs. Never match on a guess. */
export type Missing = "budget" | "target" | "goal";
export function missingEssentials(s: Spec): Missing[] {
  const m: Missing[] = [];
  if (!s.budget.total_eur || s.budget.total_eur <= 0) m.push("budget");
  if (!s.target.role.trim() && !s.target.domain.trim()) m.push("target");
  if (s.goal.trim().length < 8) m.push("goal");
  return m;
}
export function followupFor(m: Missing[]): string {
  const need = m.includes("budget") && m.includes("target")
    ? "What is your total budget for this test, and what kind of person (role or field) should test it?"
    : m.includes("budget") ? "What is your total budget for this test (in euros), and by when do you need results?"
    : m.includes("target") ? "Who exactly should test it: what role or field, and what do they do regularly that matters for your product?"
    : "What is the main thing you want to learn from this test?";
  return m.length > 2 ? `${need} Also, what do you most want to learn?` : need;
}

const num = (v: unknown): number | null => (typeof v === "number" && isFinite(v) ? v : typeof v === "string" && v.trim() && isFinite(Number(v)) ? Number(v) : null);
const str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const arr = (v: unknown, items: number, len: number) => (Array.isArray(v) ? v.map((x) => str(x, len)).filter(Boolean).slice(0, items) : typeof v === "string" && v.trim() ? [str(v, len)] : []);

/** Tolerant conversion of whatever Gemini returned into a valid Spec (truncates and defaults instead of rejecting). */
export function coerceSpec(raw: unknown, tz: string): Spec {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const p = r.product ?? {}, tg = r.target ?? {}, b = r.budget ?? {};
  const formats = arr(r.formats ?? r.format, 3, 20).map((f) => f.toLowerCase()).filter((f): f is "interview" | "usability" | "sdk" => ["interview", "usability", "sdk"].includes(f));
  const clampN = (n: number | null, lo: number, hi: number) => (n === null ? null : Math.min(hi, Math.max(lo, n)));
  const count = num(r.tester_count);
  return {
    product: { name: str(p.name, 100), url: str(p.url, 300), what: str(p.what, 600), stage: str(p.stage, 60), platform: ["web", "ios", "android", "desktop"].includes(str(p.platform, 30).toLowerCase()) ? str(p.platform, 30).toLowerCase() : "web" },
    target: { role: str(tg.role, 120), domain: str(tg.domain, 80), behaviours: arr(tg.behaviours, 8, 120), exclusions: arr(tg.exclusions, 8, 80) },
    goal: str(r.goal, 600),
    budget: { total_eur: clampN(num(b.total_eur), 0, 100_000) || null, timeline_days: clampN(num(b.timeline_days), 1, 60) === null ? null : Math.round(clampN(num(b.timeline_days), 1, 60)!) },
    formats: [...new Set(formats)],
    tester_count: count === null ? null : Math.round(clampN(count, 1, 200)!),
    reward_eur: clampN(num(r.reward_eur), 1, 1000),
    est_minutes: clampN(num(r.est_minutes), 3, 240) === null ? null : Math.round(clampN(num(r.est_minutes), 3, 240)!),
    founder_timezone: tz,
  };
}
