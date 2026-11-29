import "server-only";
import { q, one } from "./db";
import { chQuery } from "./ch";
import { randomToken } from "./crypto";

// "Connect your SDK" (D32): stages and A/B tests appear on their own once the founder's product sends
// alpha.step(...) / alpha.variant(...). Detection reads ClickHouse; experiments come from Postgres.

export type Milestone = { name: string; label: string; events: number; users: number; first_seen: string; last_seen: string; offset_s: number };
export type DetectedExperiment = { key: string; variants: string[]; goal: string | null; status: string; created_at: string; exposures: number; conversions: number };

const NAME_RE = /^[a-z][a-z0-9_]{1,40}$/;

/** imported_note → "Imported note" */
export function humanize(name: string): string {
  const s = name.replace(/_/g, " ").replace(/\s+/g, " ").trim();
  return s ? s[0].toUpperCase() + s.slice(1) : name;
}

async function productTests(productId: string) {
  return (await q<{ id: string }>("SELECT id FROM tests WHERE product_id = $1", [productId])).map((r) => r.id);
}

/** Step names this product has sent, in the order users usually reach them (average time since each user's first step). */
export async function detectMilestones(productId: string): Promise<Milestone[]> {
  const tests = await productTests(productId);
  const rows = await chQuery<{ name: string; n: string; users: string; first: string; last: string; off: string }>(
    `SELECT name, count() AS n, uniqExact(tester_id_hash) AS users, min(ts) AS first, max(ts) AS last, round(avg(off)) AS off
     FROM (
       SELECT name, tester_id_hash, ts,
              toUnixTimestamp(ts) - min(toUnixTimestamp(ts)) OVER (PARTITION BY tester_id_hash) AS off
       FROM events
       WHERE type = 'step' AND ts > now() - INTERVAL 60 DAY
         AND (JSONExtractString(props, 'product_id') = {p:String} OR test_id IN {t:Array(String)})
     )
     GROUP BY name ORDER BY off, first LIMIT 60`,
    { p: productId, t: tests.length ? tests : ["-"] },
  );
  return rows
    .filter((r) => NAME_RE.test(r.name))
    .map((r) => ({
      name: r.name, label: humanize(r.name), events: Number(r.n), users: Number(r.users),
      first_seen: new Date(r.first.replace(" ", "T") + "Z").toISOString(), last_seen: new Date(r.last.replace(" ", "T") + "Z").toISOString(), offset_s: Number(r.off),
    }));
}

export async function detectExperiments(productId: string): Promise<DetectedExperiment[]> {
  const exps = await q<{ key: string; variants: string[]; goal_step: string | null; status: string; created_at: string }>(
    "SELECT key, variants, goal_step, status, created_at FROM experiments WHERE product_id = $1 ORDER BY created_at",
    [productId],
  );
  if (!exps.length) return [];
  const tests = await productTests(productId);
  const counts = await chQuery<{ name: string; type: string; n: string }>(
    `SELECT name, type, uniqExact(tester_id_hash) AS n FROM events
     WHERE type IN ('exposure', 'conversion') AND name IN {k:Array(String)}
       AND (JSONExtractString(props, 'product_id') = {p:String} OR test_id IN {t:Array(String)})
     GROUP BY name, type`,
    { k: exps.map((e) => e.key), p: productId, t: tests.length ? tests : ["-"] },
  ).catch(() => []);
  const get = (k: string, t: string) => Number(counts.find((c) => c.name === k && c.type === t)?.n ?? 0);
  return exps.map((e) => ({ key: e.key, variants: e.variants, goal: e.goal_step, status: e.status, created_at: e.created_at, exposures: get(e.key, "exposure"), conversions: get(e.key, "conversion") }));
}

/** Find the founder's product for this link (or name), or register it. Gives the SDK key before any test exists. */
export async function findOrCreateProduct(founderId: string, url: string, name: string, category = "general") {
  const origin = new URL(url).origin;
  const found = await one<{ id: string; name: string; url: string; sdk_key: string; is_sample: boolean }>(
    `SELECT id, name, url, sdk_key, is_sample FROM products WHERE founder_id = $1 AND (url = $2 OR url LIKE $3 || '%' OR lower(name) = lower($4))
     ORDER BY created_at LIMIT 1`,
    [founderId, url, origin, name],
  );
  if (found) return found;
  return (await one<{ id: string; name: string; url: string; sdk_key: string; is_sample: boolean }>(
    `INSERT INTO products (founder_id, name, url, category, sdk_key) VALUES ($1, $2, $3, $4, $5) RETURNING id, name, url, sdk_key, is_sample`,
    [founderId, name, url, category, `pk_${randomToken(12)}`],
  ))!;
}
