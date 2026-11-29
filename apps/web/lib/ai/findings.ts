import "server-only";
import { z } from "zod";
import { generateJson, generateText, fence } from "./gemini";
import { MODELS } from "../env";
import { one, q } from "../db";
import type { FindingsResult } from "../founder-queries";

// HOverview "What the AI found" + "Moment to watch" (Gemini over issues, feedback and struggles).
// Free plan: one AI analysis per test. Continuous subscription: unlimited (D23).

const TAGS = ["Blocker", "Bug", "UX", "Pricing", "Idea", "Praise", "Testing"] as const;
const clip = (n: number) => z.string().transform((v) => v.slice(0, n));
const FindingsSchema = z.object({
  summary: clip(700),
  findings: z
    .array(
      z.object({
        title: clip(90),
        evidence: clip(160).default(""),
        tag: z.string().transform((t) => TAGS.find((x) => x.toLowerCase() === t.trim().toLowerCase()) ?? "UX"),
        severity: z.coerce.number().transform((n) => Math.max(1, Math.min(4, Math.round(n) || 2))).default(2),
      }),
    )
    .transform((a) => a.slice(0, 5)),
  moment: z
    .object({ session_id: z.string(), t: z.coerce.number().min(0), label: clip(80), quote: clip(200).default(""), hit: clip(60).default("") })
    .nullable()
    .default(null),
});

export class PlanLimitError extends Error {}

async function gather(testId: string) {
  const [test, steps, issues, feedback, sessions] = await Promise.all([
    one<{ title: string; summary: string; learning_goals: string[]; product_id: string; is_sample: boolean }>("SELECT title, summary, learning_goals, product_id, is_sample FROM tests WHERE id = $1", [testId]),
    q<{ ord: number; label: string; n: number }>(
      `SELECT st.ord, st.label, (SELECT count(*)::int FROM step_completions sc WHERE sc.step_id = st.id AND sc.status = 'verified') AS n
       FROM steps st WHERE st.test_id = $1 ORDER BY st.ord`, [testId]),
    q<{ title: string; detail: string; severity: number; count: number; quotes: unknown }>("SELECT title, detail, severity, count, quotes FROM issues WHERE test_id = $1 ORDER BY count * severity DESC LIMIT 15", [testId]),
    q<{ text: string; voice_transcript: unknown; score: string; session_id: string }>(
      `SELECT f.text, f.voice_transcript, f.score::text, f.session_id FROM feedback f JOIN sessions s ON s.id = f.session_id
       WHERE s.test_id = $1 ORDER BY f.created_at DESC LIMIT 40`, [testId]),
    q<{ id: string; name: string; struggles: unknown; summary: string | null; has_rec: boolean }>(
      `SELECT s.id, u.name, s.analysis->'struggles' AS struggles, s.analysis->>'summary' AS summary,
              (s.recording_key IS NOT NULL AND NOT s.recording_deleted) AS has_rec
       FROM sessions s JOIN users u ON u.id = s.tester_id WHERE s.test_id = $1 ORDER BY s.started_at DESC LIMIT 40`, [testId]),
  ]);
  return { test, steps, issues, feedback, sessions };
}

export async function runFindings(testId: string, trigger: "manual" | "sessions" | "nightly" | "release" = "manual"): Promise<FindingsResult> {
  const g = await gather(testId);
  if (!g.test) throw new Error("Test not found");
  const plan = await one<{ subscription: string }>("SELECT subscription FROM products WHERE id = $1", [g.test.product_id]);
  if (plan?.subscription !== "continuous") {
    const used = await one<{ n: number }>(
      `SELECT count(*)::int AS n FROM analyses WHERE test_id = $1 AND status = 'done'
       AND COALESCE(result->>'kind', 'findings') = 'findings' AND NOT COALESCE((result->>'is_sample')::boolean, false)`,
      [testId],
    );
    if ((used?.n ?? 0) >= 1) throw new PlanLimitError("The free plan includes one AI analysis per test. Switch to Continuous improvement for unlimited analyses.");
  }
  const withRec = g.sessions.filter((s) => s.has_rec).map((s) => ({ session_id: s.id, tester: s.name, struggles: s.struggles, summary: s.summary }));
  const result = await generateJson({
    model: MODELS.main,
    thinkingBudget: 1024,
    maxOutputTokens: 12000,
    temperature: 0.3,
    schema: FindingsSchema,
    system:
      "You analyse a user test for a founder. Combine merged issues, testers' feedback and struggle moments from recordings. " +
      "Return JSON {summary, findings, moment}. summary: 2-3 plain sentences, most important first, with numbers. " +
      "findings: up to 4 ranked items {title (short, concrete), evidence (e.g. '4 clips · 5 quotes · blocks step 2'), tag, severity 1-4}. " +
      "Use tag Blocker only when it stops testers reaching a step. Never judge whether testers liked the product; focus on what to fix and what they would pay. " +
      "moment: the single most useful clip to watch, chosen ONLY from sessions listed under recordings with a struggle t in seconds: " +
      "{session_id, t, label (what happens, e.g. 'Import PDF · spinning 41 s'), quote (tester's words if any), hit (e.g. '4 of 10 testers hit this')}; null if none.",
    parts: [
      fence("test", { title: g.test.title, summary: g.test.summary, goals: g.test.learning_goals, steps: g.steps }, 4000),
      fence("issues", g.issues, 10_000),
      fence("feedback", g.feedback.map((f) => ({ score: f.score, text: f.text, interview: f.voice_transcript })), 20_000),
      fence("recordings", withRec, 10_000),
    ],
  });
  if (result.moment && !withRec.some((s) => s.session_id === result.moment!.session_id)) result.moment = null;
  await q(
    `INSERT INTO analyses (product_id, test_id, trigger, status, result, sessions_seen) VALUES ($1, $2, $3, 'done', $4, $5)`,
    [g.test.product_id, testId, trigger, JSON.stringify({ kind: "findings", ...result, ...(g.test.is_sample ? { is_sample: true } : {}) }), g.sessions.length],
  );
  return result;
}

/** "Ask your results": answers only from this test's data. */
export async function askResults(testId: string, question: string): Promise<string> {
  const g = await gather(testId);
  if (!g.test) throw new Error("Test not found");
  const transcripts = await q<{ name: string; transcript: unknown }>(
    `SELECT u.name, s.transcript FROM sessions s JOIN users u ON u.id = s.tester_id WHERE s.test_id = $1 AND jsonb_array_length(s.transcript) > 0 LIMIT 20`,
    [testId],
  );
  return generateText({
    model: MODELS.main,
    thinkingBudget: 512,
    maxOutputTokens: 6000,
    temperature: 0.2,
    system:
      "Answer the founder's question about their user test using only the data provided. Be concrete: counts, short quotes with the tester's first name. " +
      "If the data can't answer it, say so and suggest what to ask testers next time. Plain text, at most 120 words.",
    parts: [
      fence("question", question, 500),
      fence("test", { title: g.test.title, goals: g.test.learning_goals, steps: g.steps }, 3000),
      fence("issues", g.issues, 8000),
      fence("feedback", g.feedback.map((f) => ({ text: f.text, interview: f.voice_transcript })), 16_000),
      fence("think_aloud", transcripts, 12_000),
    ],
  });
}

/** Ask tab: answer plus, when useful, one chart. The model only names a dataset id; the numbers come from our own queries. */
export async function askWithChart(testId: string, question: string, history: { role: "user" | "assistant"; text: string }[]) {
  const { testDatasets, DATASET_HELP } = await import("../test-datasets");
  const [g, ds, transcripts] = await Promise.all([
    gather(testId),
    testDatasets(testId),
    q<{ name: string; transcript: unknown }>(
      `SELECT u.name, s.transcript FROM sessions s JOIN users u ON u.id = s.tester_id WHERE s.test_id = $1 AND jsonb_array_length(s.transcript) > 0 LIMIT 20`,
      [testId],
    ),
  ]);
  if (!g.test) throw new Error("Test not found");
  const ids = Object.keys(DATASET_HELP) as (keyof typeof DATASET_HELP)[];
  const Schema = z.object({
    answer: clip(1400),
    chart: z.string().nullable().default(null).transform((c) => (c && (ids as string[]).includes(c) ? (c as keyof typeof DATASET_HELP) : null)),
    chart_title: clip(80).nullable().default(null),
  });
  // Compact numbers the model can quote (the same data the chart will show).
  const numbers = {
    funnel: ds.funnel.stages.map((s) => ({ stage: s.label, reached: s.n, stuck: s.struggled ?? 0 })),
    countries: ds.countries.rows,
    skills: ds.skills.items, devices: ds.devices.items, issues: ds.issues.items,
    insight_scores: ds.insight_scores.items, sessions_per_day: ds.sessions_per_day.items,
    // Labelled non-empty cells only (a raw grid gets misread).
    sessions_by_weekday_and_time_berlin: ds.activity_heatmap.grid.flatMap((row, d) => row.map((n, h) => ({ day: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][d], time: `${h * 3}:00–${h * 3 + 3}:00`, sessions: n }))).filter((c) => c.sessions > 0),
  };
  const r = await generateJson({
    model: MODELS.main,
    thinkingBudget: 256,
    maxOutputTokens: 3000,
    timeoutMs: 45_000,
    temperature: 0.2,
    schema: Schema,
    system:
      "You answer a founder's questions about one user test, like an analyst in a chat. Use only the data provided. " +
      "Be concrete: counts, percentages and short quotes with the tester's first name. If the data can't answer, say so and suggest what to ask testers next time. " +
      "Plain text, at most 140 words, no markdown headings. " +
      `If a chart would help, set chart to exactly one of: ${ids.map((i) => `${i} (${DATASET_HELP[i]})`).join("; ")}. Otherwise chart = null. ` +
      "chart_title: a short title that states the takeaway (e.g. 'Most testers stop at Import'). Return JSON {answer, chart, chart_title}.",
    parts: [
      fence("conversation_so_far", history, 4000),
      fence("question", question, 500),
      fence("test", { title: g.test.title, goals: g.test.learning_goals }, 2000),
      fence("numbers", numbers, 12_000),
      fence("issues", g.issues, 6000),
      fence("feedback", g.feedback.map((f) => ({ score: f.score, text: f.text, interview: f.voice_transcript })), 14_000),
      fence("think_aloud", transcripts, 10_000),
    ],
  });
  const chart = r.chart ? { ...ds[r.chart], title: r.chart_title || ds[r.chart].title } : null;
  return { answer: r.answer, chart };
}
