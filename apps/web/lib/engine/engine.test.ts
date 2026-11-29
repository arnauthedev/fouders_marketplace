import { test } from "node:test";
import assert from "node:assert/strict";
import { applyFilters, blockedTermsFor, tzGapHours, type FilterCtx } from "./filters.ts";
import { scoreCandidate, keywordSimilarity, semanticFromCosine, pickCohort, qualityPart, behaviourPart } from "./scoring.ts";
import { budgetPlan } from "./budget.ts";
import { WEIGHTS, COHORT } from "./config.ts";
import type { Cand, Spec } from "./types.ts";

const spec: Spec = {
  product: { name: "PayHop", url: "https://payhop.example", what: "cross-border payments app for freelancers", stage: "beta", platform: "web" },
  target: { role: "freelance designer", domain: "fintech", behaviours: ["sends international invoices", "uses Wise"], exclusions: ["Wise", "Revolut"] },
  goal: "learn the biggest frictions when sending cross-border payments",
  budget: { total_eur: 200, timeline_days: 5 },
  formats: ["usability"],
  tester_count: 10,
  reward_eur: null,
  est_minutes: 20,
  founder_timezone: "Europe/Berlin",
};
const cand = (o: Partial<Cand> = {}): Cand => ({
  id: "t1", first_name: "Ana", role: "Freelance designer", company: "Self", seniority: "Senior", domains: ["fintech"], skills: ["design"], tools: ["Wise", "Notion"],
  pain_points: ["Sending international invoices takes days"], formats: ["usability", "interview"], timezone: "Europe/Lisbon", hours_per_week: 5, consent_count: 4,
  quality: null, sample_score: 4, rating_avg: null, ratings_n: 0, completed: 0, invited: 0, responded: 0, active_matches: 0, matched_founders: [], proven: false, ...o,
});
const ctx = (o: Partial<FilterCtx> = {}): FilterCtx => ({ founderId: "f1", spec, concurrencyCap: 3, maxTzGapHours: 6, excludePreviouslyMatched: true, requiredConsents: 4, blockedTerms: blockedTermsFor(spec, "PayHop Ltd"), ...o });
const reason = (c: Cand, o?: Partial<FilterCtx>) => applyFilters([c], ctx(o)).excluded[0]?.reason ?? null;

test("filters: a good candidate passes", () => assert.equal(reason(cand()), null));
test("filters: missing consents", () => assert.equal(reason(cand({ consent_count: 3 })), "missing consents"));
test("filters: unsupported format", () => assert.equal(reason(cand({ formats: ["sdk"] })), "format not supported"));
test("filters: competitor employer (exclusion list)", () => assert.match(reason(cand({ company: "Wise Ltd" }))!, /competitor/));
test("filters: 'Wise or Revolut' style exclusions are split into separate terms", () => {
  const sp = { ...spec, target: { ...spec.target, exclusions: ["Wise or Revolut"] } };
  assert.match(reason(cand({ company: "Revolut Bank" }), { spec: sp, blockedTerms: blockedTermsFor(sp) })!, /competitor/);
});
test("filters: strips lead-in phrases like 'no one from'", () => {
  const sp = { ...spec, target: { ...spec.target, exclusions: ["no one from Wise or Revolut"] } };
  assert.match(reason(cand({ company: "Wise Ltd" }), { spec: sp, blockedTerms: blockedTermsFor(sp) })!, /competitor/);
});
test("filters: 'anyone who works at X or Y' reduces to X and Y", () => {
  const sp = { ...spec, target: { ...spec.target, exclusions: ["anyone who works at Wise or Revolut"] } };
  assert.deepEqual(blockedTermsFor(sp).filter((t) => t !== "payhop"), ["wise", "revolut"]);
});
test("filters: exclusions match whole words only", () => {
  assert.equal(reason(cand({ company: "Otherwise Studio" })), null);
});
test("filters: founder's own company", () => assert.match(reason(cand({ company: "PayHop Ltd" }))!, /competitor/));
test("filters: concurrency cap", () => assert.equal(reason(cand({ active_matches: 3 })), "too many active tests"));
test("filters: previously matched to this founder only", () => {
  assert.equal(reason(cand({ matched_founders: ["f1"] })), "already matched to this founder");
  assert.equal(reason(cand({ matched_founders: ["f2"] })), null);
});
test("filters: interview needs a close time zone, usability does not", () => {
  const interview = { ...spec, formats: ["interview" as const] };
  assert.match(reason(cand({ timezone: "Asia/Tokyo", formats: ["interview"] }), { spec: interview })!, /time zone/);
  assert.equal(reason(cand({ timezone: "Asia/Tokyo" })), null);
});
test("tzGapHours is symmetric and wraps", () => {
  const at = new Date("2026-01-15T12:00:00Z");
  assert.equal(tzGapHours("Europe/Berlin", "UTC", at), 1);
  assert.equal(tzGapHours("UTC", "Europe/Berlin", at), 1);
  assert.equal(tzGapHours("Pacific/Auckland", "America/Los_Angeles", at), 3);
});

test("scoring: stays within 0-100 and ranks the better fit higher", () => {
  const good = scoreCandidate(cand(), spec, 0.9, WEIGHTS);
  const weak = scoreCandidate(cand({ role: "Plumber", domains: ["trades"], skills: [], tools: [], pain_points: [], sample_score: 1, hours_per_week: 1 }), spec, 0.1, WEIGHTS);
  for (const s of [good, weak]) assert.ok(s.score >= 0 && s.score <= 100);
  assert.ok(good.score > weak.score + 30);
});
test("scoring: weights are honoured", () => {
  const onlySemantic = { semantic: 1, behaviour: 0, quality: 0, availability: 0, responsiveness: 0 };
  assert.equal(scoreCandidate(cand(), spec, 0.5, onlySemantic).score, 50);
});
test("semanticFromCosine maps typical cosines onto 0..1", () => {
  assert.equal(semanticFromCosine(0.3), 0);
  assert.equal(semanticFromCosine(0.9), 1);
  assert.ok(Math.abs(semanticFromCosine(0.625) - 0.5) < 1e-9);
});
test("keywordSimilarity fallback", () => {
  assert.ok(keywordSimilarity("freelance designer fintech", "Freelance designer in fintech") > 0.5);
  assert.equal(keywordSimilarity("plumber", "fintech designer"), 0);
});
test("quality: ratings override; unproven defaults to neutral", () => {
  assert.equal(qualityPart(cand({ quality: 80 })), 0.8);
  assert.ok(Math.abs(qualityPart(cand({ sample_score: null })) - 0.5) < 1e-9);
});
test("behaviour part rewards named behaviours", () => {
  assert.ok(behaviourPart(cand(), spec) > behaviourPart(cand({ tools: [], pain_points: [], domains: [], role: "Chef" }), spec));
});

test("cohort: target met, reserves added, fresh and adjacent slots used", () => {
  const ranked = Array.from({ length: 20 }, (_, i) => ({ id: `c${i}`, score: 95 - i, proven: i % 5 !== 4, domainOverlap: i % 7 !== 6 }));
  const picks = pickCohort(ranked, 10, COHORT);
  const primary = picks.filter((p) => p.primary);
  assert.equal(primary.length, 10);
  assert.equal(picks.length, 15); // + 50% reserves
  assert.ok(primary.some((p) => p.slot === "new"), "has a new/unproven slot");
  assert.ok(primary.filter((p) => p.slot === "core").length >= 6, "mostly core");
  assert.equal(new Set(picks.map((p) => p.id)).size, picks.length, "no duplicates");
});
test("cohort: thin pool returns everyone, no crash", () => {
  const picks = pickCohort([{ id: "a", score: 70, proven: true, domainOverlap: true }], 5, COHORT);
  assert.deepEqual(picks.map((p) => p.id), ["a"]);
});

test("budget: covers the ask", () => {
  const p = budgetPlan({ budget_eur: 200, reward_eur: 10, est_minutes: 20, desired_count: 10 });
  assert.equal(p.count, 20); assert.equal(p.target, 10); assert.equal(p.covers, true); assert.equal(p.alternatives.length, 0);
});
test("budget: too small gives alternatives and never shrinks silently", () => {
  const p = budgetPlan({ budget_eur: 50, reward_eur: 10, est_minutes: 30, desired_count: 10 });
  assert.equal(p.covers, false); assert.equal(p.count, 5);
  assert.deepEqual(p.alternatives.map((a) => a.kind).sort(), ["fewer", "lower_reward", "shorter"]);
});
test("budget: default reward comes from minutes; zero budget has no count", () => {
  assert.equal(budgetPlan({ budget_eur: 100, reward_eur: null, est_minutes: 20, desired_count: null }).reward_eur, 4);
  assert.equal(budgetPlan({ budget_eur: null, reward_eur: null, est_minutes: 20, desired_count: null }).count, 0);
});
