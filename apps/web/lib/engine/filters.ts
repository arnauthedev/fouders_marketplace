import type { Cand, Spec } from "./types.ts";

// Stage 1: hard filters. Pure. Each returns a reason when the tester is excluded. (Status, consents and "is sample" are filtered in SQL.)

export function tzOffsetHours(tz: string, at = new Date()): number | null {
  try {
    const fmt = (z: string) => new Date(at.toLocaleString("en-US", { timeZone: z }));
    return (fmt(tz).getTime() - fmt("UTC").getTime()) / 3_600_000;
  } catch {
    return null;
  }
}
export const tzGapHours = (a: string, b: string, at = new Date()): number | null => {
  const x = tzOffsetHours(a, at), y = tzOffsetHours(b, at);
  if (x === null || y === null) return null;
  const d = Math.abs(x - y) % 24;
  return Math.min(d, 24 - d);
};

export type FilterCtx = { founderId: string; spec: Spec; concurrencyCap: number; maxTzGapHours: number; excludePreviouslyMatched: boolean; requiredConsents: number; blockedTerms: string[]; now?: Date };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

/** Terms that mean "works at a competitor or the founder's own company": exclusions from the spec plus the product and company names. */
export function blockedTermsFor(spec: Spec, founderCompany = ""): string[] {
  const split = (xs: string[]) => xs.flatMap((x) => x.split(/,|;|\/|\bor\b|\band\b/i));
  const lead = /^(?:.*\b(?:works? at|working at|works? for|employees? (?:of|from)|staff (?:of|from)|people (?:from|at)|anyone (?:from|at)|no one from|nobody from)\s+|(?:no|not|nor|exclude|avoid)\s+)/;
  return [...split(spec.target.exclusions), spec.product.name, founderCompany].map(norm).map((t) => t.replace(lead, "")).filter((t) => t.length >= 3);
}

export function filterReason(c: Cand, ctx: FilterCtx): string | null {
  if (c.consent_count < ctx.requiredConsents) return "missing consents";
  if (ctx.spec.formats.length && c.formats.length && !ctx.spec.formats.some((f) => c.formats.includes(f))) return "format not supported";
  if (ctx.spec.formats.includes("interview") && !ctx.spec.formats.some((f) => f !== "interview" && c.formats.includes(f)) && ctx.spec.founder_timezone && c.timezone) {
    const gap = tzGapHours(c.timezone, ctx.spec.founder_timezone, ctx.now);
    if (gap !== null && gap > ctx.maxTzGapHours) return "time zone too far for an interview";
  }
  if (c.hours_per_week < 1) return "no availability";
  const company = norm(c.company);
  const role = norm(c.role);
  const has = (hay: string, t: string) => ` ${hay} `.includes(` ${t} `); // whole words: "wise" must not hit "Otherwise Inc"
  if (company && ctx.blockedTerms.some((t) => has(company, t) || has(t, company))) return "works at a competitor or the founder's company";
  if (role && ctx.blockedTerms.some((t) => has(role, t))) return "excluded role";
  if (c.active_matches >= ctx.concurrencyCap) return "too many active tests";
  if (ctx.excludePreviouslyMatched && c.matched_founders.includes(ctx.founderId)) return "already matched to this founder";
  return null;
}

export function applyFilters(cands: Cand[], ctx: FilterCtx): { passed: Cand[]; excluded: { id: string; reason: string }[] } {
  const passed: Cand[] = [];
  const excluded: { id: string; reason: string }[] = [];
  for (const c of cands) {
    const r = filterReason(c, ctx);
    if (r) excluded.push({ id: c.id, reason: r });
    else passed.push(c);
  }
  return { passed, excluded };
}
