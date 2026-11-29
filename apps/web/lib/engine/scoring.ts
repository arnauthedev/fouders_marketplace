import { tzGapHours } from "./filters.ts";
import type { Cand, CohortMix, Parts, Spec, Weights } from "./types.ts";

// Stage 2: fit score 0-100. Pure; weights are passed in (see config.ts). Each part is 0..1.
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const STOP = new Set(["the", "and", "for", "with", "that", "who", "are", "use", "uses", "using", "often", "every", "day", "daily", "people", "someone", "tester", "testers", "of", "to", "in", "a", "an", "on", "at", "or", "is"]);
export const words = (s: string): string[] => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w));

export function specText(spec: Spec): string {
  return [spec.target.role, spec.target.domain, ...spec.target.behaviours, spec.goal, spec.product.what].filter(Boolean).join(". ");
}
export function candText(c: Cand): string {
  return [c.role, c.company, c.seniority, c.domains.join(", "), c.skills.join(", "), `Uses: ${c.tools.join(", ")}`, ...c.pain_points].filter(Boolean).join(". ");
}

/** Fallback when embeddings are unavailable: word overlap, scaled like the cosine path. */
export function keywordSimilarity(a: string, b: string): number {
  const A = new Set(words(a)), B = new Set(words(b));
  if (!A.size || !B.size) return 0;
  let hit = 0;
  for (const w of A) if (B.has(w)) hit++;
  return clamp01((hit / Math.min(A.size, B.size)) * 2.5);
}
export const semanticFromCosine = (cos: number) => clamp01((cos - 0.45) / 0.35);

export function behaviourPart(c: Cand, spec: Spec): number {
  const pool = new Set(words([c.role, c.domains.join(" "), c.skills.join(" "), c.tools.join(" "), c.pain_points.join(" ")].join(" ")));
  const beh = spec.target.behaviours.filter(Boolean);
  const coverage = beh.length ? beh.filter((b) => words(b).some((w) => pool.has(w))).length / beh.length : 0.5;
  const domain = spec.target.domain ? (c.domains.some((d) => words(d).some((w) => words(spec.target.domain).includes(w))) ? 1 : 0) : 0.5;
  const role = spec.target.role ? (words(spec.target.role).some((w) => words(c.role).includes(w)) ? 1 : 0) : 0.5;
  return clamp01(0.5 * coverage + 0.3 * domain + 0.2 * role);
}

export function qualityPart(c: Cand): number {
  if (c.quality !== null) return clamp01(c.quality / 100);
  const sample = c.sample_score !== null ? c.sample_score / 5 : 0.5;
  const rating = c.rating_avg !== null ? c.rating_avg / 5 : sample;
  const completion = c.invited >= 1 ? c.completed / c.invited : 0.5;
  return clamp01(0.4 * sample + 0.4 * rating + 0.2 * completion);
}

export function availabilityPart(c: Cand, spec: Spec): number {
  const hours = clamp01(c.hours_per_week / 5);
  const gap = c.timezone && spec.founder_timezone ? tzGapHours(c.timezone, spec.founder_timezone) : null;
  const tz = gap === null ? 0.6 : clamp01(1 - gap / 12);
  return 0.7 * hours + 0.3 * tz;
}

export function responsivenessPart(c: Cand): number {
  return c.invited >= 2 ? clamp01(c.responded / c.invited) : 0.5;
}

export function scoreCandidate(c: Cand, spec: Spec, semantic: number, w: Weights): { score: number; parts: Parts } {
  const parts: Parts = { semantic: clamp01(semantic), behaviour: behaviourPart(c, spec), quality: qualityPart(c), availability: availabilityPart(c, spec), responsiveness: responsivenessPart(c) };
  const total = (Object.keys(w) as (keyof Weights)[]).reduce((a, k) => a + w[k] * parts[k], 0) / (Object.values(w).reduce((a, b) => a + b, 0) || 1);
  return { score: Math.round(total * 100), parts };
}

/** Deterministic one-liner, used when the Gemini rerank is unavailable. */
export function templateReason(c: Cand, parts: Parts): string {
  const bits: string[] = [];
  bits.push(`${c.role || "Tester"}${c.company ? ` at ${c.company}` : ""}`);
  if (parts.semantic >= 0.6) bits.push("profile closely matches your target");
  if (parts.behaviour >= 0.6) bits.push("overlaps on the behaviours you named");
  if (c.sample_score !== null && c.sample_score >= 4) bits.push("gave specific feedback in our sample task");
  return bits.join("; ");
}

// Stage 4: cohort mix. Mostly core fit, some adjacent profiles, and slots for new or unproven testers.
export type Ranked = { id: string; score: number; proven: boolean; domainOverlap: boolean };
export type Pick = { id: string; slot: "core" | "adjacent" | "new"; primary: boolean };

export function pickCohort(ranked: Ranked[], target: number, mix: CohortMix, maxTotal = 40): Pick[] {
  const sorted = [...ranked].sort((a, b) => b.score - a.score);
  const taken = new Set<string>();
  const out: Pick[] = [];
  const take = (r: Ranked, slot: Pick["slot"], primary: boolean) => { taken.add(r.id); out.push({ id: r.id, slot, primary }); };
  const n = Math.min(target, sorted.length);
  const freshSlots = mix.fresh > 0 && n >= 4 ? Math.max(1, Math.round(n * mix.fresh)) : Math.round(n * mix.fresh);
  const adjSlots = mix.adjacent > 0 && n >= 4 ? Math.max(1, Math.round(n * mix.adjacent)) : Math.round(n * mix.adjacent);
  for (const r of sorted.filter((r) => !r.proven).slice(0, freshSlots)) take(r, "new", true);
  for (const r of sorted.filter((r) => !r.domainOverlap && !taken.has(r.id)).slice(0, adjSlots)) if (out.length < n) take(r, "adjacent", true);
  for (const r of sorted) if (out.length < n && !taken.has(r.id)) take(r, "core", true);
  const reserves = Math.ceil(n * mix.reserveRatio);
  for (const r of sorted) if (out.length < Math.min(n + reserves, maxTotal) && !taken.has(r.id)) take(r, r.proven ? (r.domainOverlap ? "core" : "adjacent") : "new", false);
  // Primary picks first (best score first), then reserves in score order.
  const score = new Map(sorted.map((r) => [r.id, r.score]));
  return out.sort((a, b) => Number(b.primary) - Number(a.primary) || (score.get(b.id) ?? 0) - (score.get(a.id) ?? 0));
}

export function domainOverlap(c: Cand, spec: Spec): boolean {
  if (!spec.target.domain.trim()) return true;
  const want = words(spec.target.domain);
  return c.domains.some((d) => words(d).some((w) => want.includes(w)));
}
