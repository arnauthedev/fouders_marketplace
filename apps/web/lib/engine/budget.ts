// Budget logic (pure): tester count = budget / reward per tester. Never silently shrinks the ask.
export type BudgetInput = { budget_eur: number | null; reward_eur: number | null; est_minutes: number | null; desired_count: number | null };
export type Alt = { kind: "fewer" | "lower_reward" | "shorter"; text: string; count: number; reward_eur: number; est_minutes: number };
export type BudgetPlan = { reward_eur: number; est_minutes: number; count: number; target: number; total_eur: number; covers: boolean; alternatives: Alt[] };

const RATE = 0.2; // € per minute (D6 guidance 0.15-0.25)
const roundHalf = (n: number) => Math.round(n * 2) / 2;

export function budgetPlan(i: BudgetInput): BudgetPlan {
  const minutes = i.est_minutes && i.est_minutes > 0 ? Math.round(i.est_minutes) : 20;
  const reward = i.reward_eur && i.reward_eur > 0 ? i.reward_eur : Math.max(3, roundHalf(minutes * RATE));
  const budget = i.budget_eur && i.budget_eur > 0 ? i.budget_eur : 0;
  const count = Math.floor(budget / reward);
  const desired = i.desired_count && i.desired_count > 0 ? Math.round(i.desired_count) : null;
  const target = desired ? Math.min(desired, count) : Math.min(count, 25);
  const covers = desired ? count >= desired : count >= 1;
  const alts: Alt[] = [];
  if (!covers) {
    const want = desired ?? 5;
    if (count >= 1) alts.push({ kind: "fewer", text: `Test with ${count} ${count === 1 ? "person" : "people"} at €${reward.toFixed(2)} each`, count, reward_eur: reward, est_minutes: minutes });
    const lower = Math.floor((budget / want) * 100) / 100;
    if (budget > 0 && lower >= 2) alts.push({ kind: "lower_reward", text: `Keep ${want} testers and pay €${lower.toFixed(2)} each`, count: want, reward_eur: lower, est_minutes: minutes });
    const short = Math.floor(budget / want / RATE);
    if (budget > 0 && short >= 5) alts.push({ kind: "shorter", text: `Keep ${want} testers and shorten the test to about ${short} minutes (€${(short * RATE).toFixed(2)} each)`, count: want, reward_eur: Math.round(short * RATE * 100) / 100, est_minutes: short });
  }
  return { reward_eur: reward, est_minutes: minutes, count, target, total_eur: Math.round(target * reward * 100) / 100, covers, alternatives: alts };
}
