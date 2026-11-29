// Pure honesty rules, shared by the HCreate form (live) and the publish API (enforced).
import { maxPerTester } from "./credits";

// ---- Honesty check (SPEC §3.1 step 8): block offers that overstate earnings or understate time ----

export type HonestyInput = {
  steps: { label: string; credits: number; day_offset: number; verification: string }[];
  est_minutes: number; days: number; spots: number; budget_cap_credits: number;
  feedback_pool: number; first_finder_bonus: number; reward_type: string; perk_description: string; perk_value_eur: number;
};
export type HonestyResult = { ok: boolean; problems: string[]; warnings: string[] };

export function honestyRules(i: HonestyInput): HonestyResult {
  const problems: string[] = [];
  const warnings: string[] = [];
  const max = maxPerTester(i.steps.map((s) => s.credits), i.feedback_pool, i.first_finder_bonus);
  const minMinutes = i.steps.length * 3 + (i.feedback_pool > 0 ? 3 : 0);
  if (i.est_minutes < minMinutes) problems.push(`${i.steps.length} steps plus feedback take at least ${minMinutes} minutes; you said ${i.est_minutes}. Raise the time so testers aren't misled.`);
  if (i.steps.some((s) => s.day_offset > 0) && i.days < 2) problems.push("A step happens on a later day, so the test lasts at least 2 days.");
  if (i.budget_cap_credits < i.spots * max) problems.push(`The budget cap (${i.budget_cap_credits} cr) can't pay ${i.spots} testers who finish everything (${i.spots * max} cr). Raise the cap or lower rewards.`);
  if (max > 0 && i.est_minutes / (max * 0.1) > 60) warnings.push("That is less than €1 per 10 minutes. Expect a slow fill; consider a higher reward.");
  if (i.reward_type !== "cash" && (!i.perk_description.trim() || !(i.perk_value_eur > 0))) problems.push("Describe the perk and its real retail value.");
  if (i.reward_type === "perk") warnings.push("Perks-only tests fill about 3× slower. Consider adding cash or letting testers choose.");
  if (i.feedback_pool === 0) warnings.push("No feedback pool: testers won't be rewarded for insightful feedback.");
  return { ok: problems.length === 0, problems, warnings };
}

