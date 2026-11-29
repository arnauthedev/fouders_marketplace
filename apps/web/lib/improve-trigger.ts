import "server-only";
import { one, q } from "./db";
import { runAnalysis, isAnalysisRunning, PlanLimitError } from "./ai/improve";

// When continuous analysis runs (D23). All triggers run in the background and never block the caller.
// - onSessionDone: after every `products.analyze_every` finished sessions (subscription), or once per test on the
//   free plan when that many sessions are done.
// - onRelease: after each deploy reported by the SDK (`release` event), subscription only.
// - maybeNightly: no scheduler tonight; HImprove calls this on load and it runs when the last analysis is > 24 h old.

function background(label: string, fn: () => Promise<unknown>) {
  fn().catch((e) => {
    if (!(e instanceof PlanLimitError)) console.error(`[improve:${label}]`, e instanceof Error ? e.message : e);
  });
}

async function lastRunAt(productId: string): Promise<Date | null> {
  const r = await one<{ at: Date }>(
    "SELECT max(created_at) AS at FROM analyses WHERE product_id = $1 AND result->>'kind' = 'improve' AND NOT COALESCE((result->>'is_sample')::boolean, false)",
    [productId],
  );
  return r?.at ?? null;
}

export async function onSessionDone(sessionId: string): Promise<void> {
  const s = await one<{ product_id: string; test_id: string; subscription: string; analyze_every: number }>(
    `SELECT t.product_id, s.test_id, p.subscription, p.analyze_every FROM sessions s JOIN tests t ON t.id = s.test_id
     JOIN products p ON p.id = t.product_id WHERE s.id = $1`,
    [sessionId],
  );
  if (!s || isAnalysisRunning(s.product_id)) return;
  const every = Math.max(1, s.analyze_every || 5);
  if (s.subscription === "continuous") {
    const since = await lastRunAt(s.product_id);
    const n = await one<{ n: number }>(
      `SELECT count(*)::int AS n FROM sessions s JOIN tests t ON t.id = s.test_id
       WHERE t.product_id = $1 AND s.status = 'done' AND s.is_sample = false AND ($2::timestamptz IS NULL OR s.finished_at > $2)`,
      [s.product_id, since],
    );
    if ((n?.n ?? 0) >= every) background("sessions", () => runAnalysis(s.product_id, "sessions", { testId: s.test_id }));
    return;
  }
  const done = await one<{ n: number }>("SELECT count(*)::int AS n FROM sessions WHERE test_id = $1 AND status = 'done' AND is_sample = false", [s.test_id]);
  if ((done?.n ?? 0) >= every) background("free", () => runAnalysis(s.product_id, "sessions", { testId: s.test_id }));
}

export async function onRelease(productId: string, version: string): Promise<void> {
  const clean = version.slice(0, 60);
  const p = await one<{ subscription: string; last_release: string | null }>(
    "SELECT subscription, last_release FROM products WHERE id = $1",
    [productId],
  );
  if (!p || p.last_release === clean) return;
  await q("UPDATE products SET last_release = $2 WHERE id = $1", [productId, clean]);
  if (p.subscription === "continuous" && !isAnalysisRunning(productId)) background("release", () => runAnalysis(productId, "release"));
}

export async function maybeNightly(productId: string): Promise<boolean> {
  const p = await one<{ subscription: string; is_sample: boolean }>("SELECT subscription, is_sample FROM products WHERE id = $1", [productId]);
  if (!p || p.subscription !== "continuous" || p.is_sample || isAnalysisRunning(productId)) return false;
  const last = await lastRunAt(productId);
  const hasSessions = await one("SELECT 1 FROM sessions s JOIN tests t ON t.id = s.test_id WHERE t.product_id = $1 AND s.status <> 'joined' LIMIT 1", [productId]);
  if (!hasSessions || (last && Date.now() - last.getTime() < 24 * 3600_000)) return false;
  background("nightly", () => runAnalysis(productId, "nightly"));
  return true;
}
