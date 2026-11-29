// Credit maths shared by server and client. 1 credit = €0.10 (D3).
export const EUR_PER_CREDIT = 0.1;

export const toEur = (credits: number) => credits * EUR_PER_CREDIT;
export function eur(credits: number): string {
  const v = toEur(credits);
  return `€${v.toFixed(v % 1 === 0 && v >= 100 ? 0 : 2)}`;
}
/** "64 cr · €6.40" — the format every money figure uses (FLOWS.md rules). */
export function crEur(credits: number): string {
  return `${Math.round(credits).toLocaleString("en")} cr · ${eur(credits)}`;
}

export type Rubric = { specific: number; reproducible: number; new: number; actionable: number };
export const RULES: { key: keyof Rubric; label: string; hint: string }[] = [
  { key: "specific", label: "Specific", hint: "Names the exact screen, step or element" },
  { key: "reproducible", label: "Reproducible", hint: "Says how to make it happen again" },
  { key: "new", label: "New", hint: "Not already reported by others or publicly known" },
  { key: "actionable", label: "Actionable", hint: "Suggests what to change" },
];
export const clampRule = (n: number) => Math.max(0, Math.min(2.5, Math.round(n * 4) / 4));
export function rubricScore(r: Rubric): number {
  return Math.round((clampRule(r.specific) + clampRule(r.reproducible) + clampRule(r.new) + clampRule(r.actionable)) * 10) / 10;
}
/** SPEC §6: feedback_credits = round(score / 10 × feedback_pool). */
export function feedbackCredits(score: number, feedbackPool: number): number {
  return Math.round((Math.max(0, Math.min(10, score)) / 10) * feedbackPool);
}

/** Max a single tester can earn on a test (same base offer for everyone, D6). */
export function maxPerTester(stepsCredits: number[], feedbackPool: number, firstFinder: number, raisePct = 0): number {
  const base = stepsCredits.reduce((a, b) => a + b, 0) + feedbackPool + firstFinder;
  return Math.round(base * (1 + raisePct / 100));
}
export const raised = (credits: number, raisePct = 0) => Math.round(credits * (1 + raisePct / 100));

/** Level from reputation (D12). */
export function levelFor(reputation: number): { level: number; name: string; next: number | null; bonusPct: number } {
  const levels = [
    { min: 0, name: "Newcomer", bonusPct: 0 },
    { min: 50, name: "Scout", bonusPct: 0 },
    { min: 150, name: "Explorer", bonusPct: 5 },
    { min: 400, name: "Pathfinder", bonusPct: 10 },
    { min: 900, name: "Pioneer", bonusPct: 15 },
  ];
  let i = 0;
  while (i + 1 < levels.length && reputation >= levels[i + 1].min) i++;
  return { level: i + 1, name: levels[i].name, next: levels[i + 1]?.min ?? null, bonusPct: levels[i].bonusPct };
}
