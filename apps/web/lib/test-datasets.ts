import "server-only";
import { funnel, funnelEnds, testSteps, countryStats, heatmap, rankedIssues, sessionsPerDay, insightDistribution, type StepRow, type FunnelStep } from "./founder-queries";
import { testerMix } from "./matching";
import { DEVICES } from "./tester-options";

export const deviceLabel = (id: string) => DEVICES.find((d) => d.id === id)?.label ?? id;

export type Stage = { key: string; label: string; n: number; struggled?: number; kind?: "start" | "step" | "end" };

/** Joined → started → every step → gave feedback (the overview funnel). */
export function funnelStages(steps: StepRow[], rows: FunnelStep[], ends: { joined: number; started: number; feedback: number }): Stage[] {
  const all: Stage[] = [
    { key: "joined", label: "Joined", n: ends.joined, kind: "start" },
    { key: "started", label: "Started testing", n: ends.started, kind: "start" },
    ...rows.map((r) => ({ key: r.key, label: `${r.ord}. ${r.label}`, n: r.reached, struggled: r.struggled, kind: "step" as const })),
    { key: "feedback", label: "Gave feedback", n: ends.feedback, kind: "end" },
  ];
  return all.map((s, i) => ({ ...s, key: `${i}-${s.key}` }));
}

const DAY_FMT = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Every chartable dataset for one test, built from real queries. The AI only picks one by id. */
export async function testDatasets(testId: string) {
  const steps = await testSteps(testId);
  const [fun, ends, geo, heat, mix, issues, perDay, scores] = await Promise.all([
    funnel(testId, steps), funnelEnds(testId), countryStats(testId), heatmap(testId), testerMix(testId).catch(() => null),
    rankedIssues(testId, 10), sessionsPerDay(testId), insightDistribution(testId),
  ]);
  const toItems = (m: Record<string, number> | undefined) => Object.entries(m ?? {}).map(([label, n]) => ({ label, n }));
  // Fill missing days so the column chart has a real time axis.
  const days: { label: string; n: number }[] = [];
  if (perDay.length) {
    const map = new Map(perDay.map((d) => [d.day, d.n]));
    for (let t = Date.parse(perDay[0].day + "T00:00:00Z"); t <= Date.parse(perDay.at(-1)!.day + "T00:00:00Z"); t += 86_400_000) {
      const k = new Date(t).toISOString().slice(0, 10);
      days.push({ label: DAY_FMT.format(new Date(t)), n: map.get(k) ?? 0 });
    }
  }
  const total = mix?.total ?? ends.joined;
  return {
    funnel: { kind: "funnel" as const, title: "Tester funnel", stages: funnelStages(steps, fun.rows, ends) },
    countries: { kind: "map" as const, title: "Testers by country", rows: geo, metric: "testers" as const },
    countries_by_insight: { kind: "map" as const, title: "Average insight score by country", rows: geo, metric: "insight" as const },
    activity_heatmap: { kind: "heatmap" as const, title: "When they test (sessions, Berlin time)", grid: heat },
    skills: { kind: "bars" as const, title: "Tester skills", items: toItems(mix?.skills), total, unit: "testers" },
    devices: { kind: "bars" as const, title: "Tester devices", items: toItems(mix?.devices).map((d) => ({ ...d, label: deviceLabel(d.label) })), total, unit: "testers" },
    issues: { kind: "bars" as const, title: "Problems by testers affected", items: issues.map((i) => ({ label: i.title, n: i.count })), total: ends.joined, unit: "testers" },
    struggles_per_step: { kind: "bars" as const, title: "Testers who got stuck, per step", items: fun.rows.map((r) => ({ label: `${r.ord}. ${r.label}`, n: r.struggled })), total: ends.joined, unit: "testers" },
    insight_scores: { kind: "columns" as const, title: "Insight scores of feedback", items: scores, unit: "feedback items" },
    sessions_per_day: { kind: "columns" as const, title: "Sessions started per day", items: days, unit: "sessions" },
  };
}
export type Datasets = Awaited<ReturnType<typeof testDatasets>>;
export const DATASET_HELP: Record<keyof Datasets, string> = {
  funnel: "how many testers reached each step, where they dropped off and got stuck",
  countries: "how many testers per country",
  countries_by_insight: "average feedback insight score per country (quality of feedback by country)",
  activity_heatmap: "sessions by weekday and time of day",
  skills: "tester skills",
  devices: "tester devices",
  issues: "ranked problems and how many testers hit each",
  struggles_per_step: "testers who got stuck at each step",
  insight_scores: "distribution of feedback insight scores (0–10)",
  sessions_per_day: "sessions started per day",
};
