import "server-only";
import { z } from "zod";
import { q, one } from "../db";
import { generateJson, fence } from "./gemini";
import { MODELS } from "../env";
import { experiments, funnelCompare, productTestIds } from "../improve-data";
import { abResults } from "../ab";
import { listFiles, readRepoFile, resolveRepo } from "../repo";
import { unifiedDiff } from "../diff";

// Continuous improvement (D23): Gemini combines issues, struggle moments, transcripts, SDK funnels
// (testers vs real users), A/B results and a read-only code overview into UI / UX / code suggestions.
// Alpha never pushes or merges: output is a plan and a diff for the founder to review.

export class PlanLimitError extends Error {}

const g = globalThis as unknown as { __alphaImproveRunning?: Set<string> };
const running = (g.__alphaImproveRunning ??= new Set());
export const isAnalysisRunning = (productId: string) => running.has(productId);

const kindOf = z.preprocess((v) => {
  const k = String(v ?? "").toLowerCase();
  return k.includes("code") || k.includes("bug") ? "code" : k === "ui" || k.includes("visual") ? "ui" : "ux";
}, z.enum(["ui", "ux", "code"]));
const clip = (n: number) => z.preprocess((v) => (typeof v === "string" ? v.slice(0, n) : v ?? ""), z.string());
const Finding = z.object({
  title: clip(140).pipe(z.string().min(3)),
  kind: kindOf,
  severity: z.preprocess((v) => Math.max(1, Math.min(4, Math.round(Number(v) || 2))), z.number().int()),
  why: clip(700).default(""),
  plan: z.preprocess((v) => (Array.isArray(v) ? v.map((x) => String(x).slice(0, 240)).slice(0, 6) : typeof v === "string" ? [v.slice(0, 240)] : []), z.array(z.string())),
  impact: clip(120).default(""),
  matches_issue: z.string().max(200).nullable().optional(),
  evidence: z
    .array(z.object({
      kind: z.preprocess((v) => { const k = String(v ?? "").toLowerCase(); return ["quote", "moment", "funnel", "ab"].includes(k) ? k : k.includes("a/b") ? "ab" : "funnel"; }, z.enum(["quote", "moment", "funnel", "ab"])),
      text: clip(400), session_id: z.string().nullable().optional(), t: z.coerce.number().nullable().optional(),
    }))
    .default([])
    .transform((a) => a.slice(0, 6)),
});
const AnalysisOut = z.object({ summary: clip(800), findings: z.array(Finding).transform((a) => a.slice(0, 8)) });

const ANALYSIS_SHAPE = `Return exactly this JSON shape:
{"summary": string (2 sentences),
 "findings": [{"title": string, "kind": "ui"|"ux"|"code", "severity": 1|2|3|4, "why": string,
   "plan": [string, ...] (2-4 short steps), "impact": string (short, e.g. "Import completion"),
   "matches_issue": string|null,
   "evidence": [{"kind": "quote"|"moment"|"funnel"|"ab", "text": string, "session_id": string|null, "t": number|null}]}]}`;

/** Turn AI format errors into a plain error (so routes don't report "Invalid input" to the founder). */
async function ai<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (e) {
    if ((e && typeof e === "object" && "issues" in e) || e instanceof SyntaxError) throw new Error("The AI returned an unexpected format. Try again.");
    throw e;
  }
}

type IssueRow = { id: string; title: string; detail: string; severity: number; count: number; quotes: { session_id: string; text: string }[]; suggested_fix: string };
type SessRow = { id: string; status: string; transcript: { t: number; text: string }[]; analysis: { struggles?: { t: number; label: string }[] }; fb: string | null };

export async function runAnalysis(productId: string, trigger: "manual" | "sessions" | "nightly" | "release", opts: { testId?: string } = {}) {
  const product = await one<{ id: string; name: string; url: string; repo_path: string | null; subscription: string; is_sample: boolean }>(
    "SELECT id, name, url, repo_path, subscription, is_sample FROM products WHERE id = $1",
    [productId],
  );
  if (!product) throw new Error("Product not found");
  const latest = opts.testId ?? (await one<{ id: string }>("SELECT id FROM tests WHERE product_id = $1 ORDER BY created_at DESC LIMIT 1", [productId]))?.id ?? null;

  if (product.subscription !== "continuous") {
    // Free plan: one AI analysis per test.
    const used = latest
      ? await one("SELECT 1 FROM analyses WHERE product_id = $1 AND test_id = $2 AND result->>'kind' = 'improve' AND NOT COALESCE((result->>'is_sample')::boolean, false)", [productId, latest])
      : null;
    if (used) throw new PlanLimitError("The free plan includes one AI analysis per test. Continuous analysis is part of the subscription.");
  }
  if (running.has(productId)) throw new PlanLimitError("An analysis is already running for this product.");
  running.add(productId);
  try {
    const testIds = await productTestIds(productId);
    const [issues, sessions, funnel, exps] = await Promise.all([
      q<IssueRow>(
        `SELECT i.id, i.title, i.detail, i.severity, i.count, i.quotes, i.suggested_fix FROM issues i JOIN tests t ON t.id = i.test_id
         WHERE t.product_id = $1 ORDER BY i.severity DESC, i.count DESC LIMIT 20`,
        [productId],
      ),
      q<SessRow>(
        `SELECT s.id, s.status, s.transcript, s.analysis, f.text AS fb FROM sessions s JOIN tests t ON t.id = s.test_id
         LEFT JOIN feedback f ON f.session_id = s.id
         WHERE t.product_id = $1 AND s.status IN ('live', 'feedback', 'done', 'abandoned') ORDER BY s.started_at DESC LIMIT 25`,
        [productId],
      ),
      funnelCompare(productId, testIds).catch(() => ({ rows: [], realBase: 0, testerBase: 0 })),
      experiments(productId),
    ]);
    const ab = await Promise.all(exps.map((e) => abResults(productId, e.key).catch(() => null)));
    const repo = resolveRepo(product.repo_path);
    const files = repo ? await listFiles(repo) : [];
    const readme = repo ? ((await readRepoFile(repo, "README.md")) ?? "").slice(0, 2500) : "";

    const sessionData = sessions.map((s) => ({
      session_id: s.id,
      status: s.status,
      struggles: (s.analysis?.struggles ?? []).slice(0, 5),
      transcript: (s.transcript ?? []).slice(0, 14).map((l) => `[${Math.round(l.t)}s] ${l.text}`).join("\n").slice(0, 1500),
      feedback: (s.fb ?? "").slice(0, 800),
    }));
    const out = await ai(generateJson({
      model: MODELS.main,
      schema: AnalysisOut,
      temperature: 0.3,
      maxOutputTokens: 6000,
      thinkingBudget: 1024,
      timeoutMs: 90_000,
      system:
        "You are Alpha's product-improvement analyst. From real tester sessions, analytics and the product's code, find the few changes " +
        "that would most improve the product. Each finding is a UI, UX or code suggestion with concrete evidence and a short fix plan. " +
        "Prefer problems seen by several people or confirmed by analytics. Never invent evidence: only cite session_id values and seconds (t) " +
        "that appear in the data. Severity: 4 blocker, 3 major, 2 minor, 1 cosmetic. If a finding is the same as an existing issue, set " +
        "matches_issue to that issue's exact title. At most 8 findings. " + ANALYSIS_SHAPE,
      parts: [
        `Product: ${product.name} (${product.url}). Trigger: ${trigger}.`,
        "Existing issues merged from tester feedback:",
        fence("issues", issues.map((i) => ({ title: i.title, detail: i.detail, severity: i.severity, testers: i.count, quotes: (i.quotes ?? []).slice(0, 2).map((x) => x.text), suggested_fix: i.suggested_fix }))),
        "Sessions (struggle moments, think-aloud transcript, feedback):",
        fence("sessions", sessionData, 24_000),
        "Funnel: % of people reaching each step, real users (SDK, 7 days) vs Alpha testers:",
        fence("funnel", funnel),
        "A/B experiments:",
        fence("ab", exps.map((e, i) => ({ key: e.key, goal: e.goal_step, real: ab[i]?.real, testers: ab[i]?.testers }))),
        repo ? "Code overview (read-only):" : "No code access: keep code suggestions high level.",
        repo ? fence("repo", { files: files.map((f) => f.path).slice(0, 150), readme }) : "",
      ].filter(Boolean),
    }));

    const sessionIds = new Set(sessions.map((s) => s.id));
    const existing = await q<{ id: string; title: string; issue_id: string | null; stage: string }>(
      "SELECT id, title, issue_id, stage FROM improve_issues WHERE product_id = $1",
      [productId],
    );
    let created = 0, updated = 0;
    for (const f of out.findings) {
      const evidence = f.evidence
        .filter((e) => !e.session_id || sessionIds.has(e.session_id))
        .map((e) => ({ kind: e.kind, text: e.text, ...(e.session_id ? { session_id: e.session_id } : {}), ...(typeof e.t === "number" ? { t: e.t } : {}) }));
      const issue = f.matches_issue ? issues.find((i) => i.title.toLowerCase() === f.matches_issue!.toLowerCase()) : undefined;
      const match = existing.find((e) => (issue && e.issue_id === issue.id) || e.title.toLowerCase() === f.title.toLowerCase());
      const plan = f.plan.map((p, n) => `${n + 1}. ${p}`).join("\n");
      if (match) {
        if (match.stage === "verified") continue;
        await q(
          `UPDATE improve_issues SET evidence = $2, why = $3, impact = $4, severity = $5,
             fix_plan = CASE WHEN stage = 'found' THEN $6 ELSE fix_plan END, updated_at = now() WHERE id = $1`,
          [match.id, JSON.stringify(evidence), f.why, f.impact, f.severity, plan],
        );
        updated++;
      } else {
        await q(
          `INSERT INTO improve_issues (product_id, issue_id, title, kind, severity, stage, evidence, fix_plan, why, impact, is_sample)
           VALUES ($1, $2, $3, $4, $5, 'found', $6, $7, $8, $9, $10)`,
          [productId, issue?.id ?? null, f.title, f.kind, f.severity, JSON.stringify(evidence), plan, f.why, f.impact, product.is_sample],
        );
        created++;
      }
    }
    const done = await one<{ n: number }>(
      "SELECT count(*)::int AS n FROM sessions s JOIN tests t ON t.id = s.test_id WHERE t.product_id = $1 AND s.status = 'done'",
      [productId],
    );
    const row = await one<{ id: string }>(
      `INSERT INTO analyses (product_id, test_id, trigger, status, result, sessions_seen) VALUES ($1, $2, $3, 'done', $4, $5) RETURNING id`,
      [productId, latest, trigger, JSON.stringify({ kind: "improve", summary: out.summary, findings: out.findings.length, created, updated }), done?.n ?? 0],
    );
    return { analysisId: row!.id, summary: out.summary, created, updated };
  } finally {
    running.delete(productId);
  }
}

// ---- Draft a fix for one improve issue ----
const Pick = z.object({ files: z.array(z.string().max(200)).max(4) });
const Draft = z.object({
  plan: z.preprocess((v) => (Array.isArray(v) ? v.map((x) => String(x).slice(0, 240)).slice(0, 6) : typeof v === "string" ? [v] : []), z.array(z.string()).min(1)),
  edits: z.array(z.object({ file: z.string().max(200), find: z.string().min(1).max(4000), replace: z.string().max(6000), note: z.string().max(300).nullable().optional() })).default([]).transform((a) => a.slice(0, 6)),
});
const DRAFT_SHAPE = `Return exactly this JSON shape: {"plan": [string, ...] (2-4 short steps), "edits": [{"file": string, "find": string, "replace": string, "note": string}]}`;

export async function draftFix(improveId: string) {
  const it = await one<{ id: string; title: string; kind: string; why: string; fix_plan: string; evidence: unknown; stage: string; repo_path: string | null; product: string }>(
    `SELECT ii.id, ii.title, ii.kind, ii.why, ii.fix_plan, ii.evidence, ii.stage, p.repo_path, p.name AS product
     FROM improve_issues ii JOIN products p ON p.id = ii.product_id WHERE ii.id = $1`,
    [improveId],
  );
  if (!it) throw new Error("Not found");
  const repo = resolveRepo(it.repo_path);
  const issueText = fence("issue", { title: it.title, kind: it.kind, why: it.why, current_plan: it.fix_plan, evidence: it.evidence });
  const system =
    "You are a careful senior engineer drafting a minimal fix for a product problem found by user testing. " +
    "Propose the smallest change that fixes it. Never add analytics keys, secrets or network calls to unknown hosts. " +
    "Edits are exact search/replace pairs: `find` must be copied verbatim from the file and be unique in it.";

  if (!repo) {
    const d = await ai(generateJson({ model: MODELS.main, schema: Draft, system, thinkingBudget: 512, parts: [`Product: ${it.product}. No code access: return a high-level plan and an empty edits list. ${DRAFT_SHAPE}`, issueText] }));
    await q(`UPDATE improve_issues SET fix_plan = $2, stage = CASE WHEN stage = 'found' THEN 'drafted' ELSE stage END, updated_at = now() WHERE id = $1`, [improveId, d.plan.map((p, n) => `${n + 1}. ${p}`).join("\n")]);
    return { plan: d.plan, diff: "", files: [] as string[], applied: 0, skipped: 0 };
  }

  const files = await listFiles(repo);
  const pick = await ai(generateJson({
    model: MODELS.fast,
    schema: Pick,
    system: "Pick the source files most likely to need a change for this problem. Return JSON {files: [...]} with at most 4 repo-relative paths from the list.",
    parts: [issueText, fence("files", files.map((f) => f.path))],
  }));
  const chosen = pick.files.filter((p) => files.some((f) => f.path === p)).slice(0, 4);
  const contents: Record<string, string> = {};
  for (const p of chosen) {
    const c = await readRepoFile(repo, p);
    if (c !== null) contents[p] = c;
  }
  const d = await ai(generateJson({
    model: MODELS.main,
    schema: Draft,
    system,
    maxOutputTokens: 8000,
    thinkingBudget: 1024,
    timeoutMs: 90_000,
    parts: [`Product: ${it.product}.`, issueText, "Relevant files (read-only):", ...Object.entries(contents).map(([p, c]) => fence(`file:${p}`, `// ${p}\n${c}`, 60_000)), DRAFT_SHAPE],
  }));

  const after: Record<string, string> = { ...contents };
  let applied = 0, skipped = 0;
  for (const e of d.edits) {
    const cur = after[e.file];
    if (cur === undefined || cur.split(e.find).length !== 2) { skipped++; continue; }
    after[e.file] = cur.replace(e.find, () => e.replace);
    applied++;
  }
  const changed = Object.keys(after).filter((p) => after[p] !== contents[p]);
  const diff = changed.map((p) => unifiedDiff(p, contents[p], after[p])).filter(Boolean).join("\n");
  const plan = d.plan.map((p, n) => `${n + 1}. ${p}`).join("\n");
  await q(
    `UPDATE improve_issues SET fix_plan = $2, diff = $3, files = $4, stage = CASE WHEN stage = 'found' THEN 'drafted' ELSE stage END, updated_at = now() WHERE id = $1`,
    [improveId, plan, diff, changed],
  );
  return { plan: d.plan, diff, files: changed, applied, skipped };
}
