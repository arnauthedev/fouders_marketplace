// Readiness check: smallest authenticated call per service. Never prints secrets.
// Run: pnpm check   (loads .env.local via node --env-file)
import { readFileSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@clickhouse/client";
import pg from "pg";

const env = process.env;
const results = [];
const redact = (s) => {
  let out = String(s ?? "");
  for (const k of ["GEMINI_API_KEY", "GRADIUM_API_KEY", "TAVILY_API_KEY", "CLICKHOUSE_PASSWORD", "DATABASE_URL", "SESSION_SECRET"]) {
    if (env[k]) out = out.split(env[k]).join(`<${k}>`);
  }
  return out.replace(/:\/\/[^@\s]+@/g, "://***@").slice(0, 300);
};

async function check(name, fn) {
  const t = Date.now();
  try {
    const detail = await fn();
    results.push({ name, ok: true, detail, ms: Date.now() - t });
  } catch (e) {
    results.push({ name, ok: false, detail: redact(e?.message ?? e), ms: Date.now() - t });
  }
}
const need = (...keys) => {
  const missing = keys.filter((k) => !env[k]);
  if (missing.length) throw new Error(`missing env: ${missing.join(", ")}`);
};
const timeout = (ms) => AbortSignal.timeout(ms);

await check("Gemini", async () => {
  need("GEMINI_API_KEY");
  const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", {
    headers: { "x-goog-api-key": env.GEMINI_API_KEY },
    signal: timeout(15000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${await r.text()}`);
  const { models = [] } = await r.json();
  const names = models.map((m) => m.name.replace("models/", ""));
  const pick = names.filter((n) => /^gemini-(2\.5|3)/.test(n)).slice(0, 12);
  return `${models.length} models; e.g. ${pick.join(", ")}`;
});

await check("Gradium", async () => {
  need("GRADIUM_API_KEY");
  const r = await fetch("https://eu.api.gradium.ai/api/usages/credits", {
    headers: { "x-api-key": env.GRADIUM_API_KEY },
    signal: timeout(15000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${await r.text()}`);
  const c = await r.json();
  return `plan "${c.plan_name}", ${c.remaining_credits}/${c.allocated_credits} credits left`;
});

await check("Tavily", async () => {
  need("TAVILY_API_KEY");
  const r = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${env.TAVILY_API_KEY}` },
    body: JSON.stringify({ query: "user testing marketplace", max_results: 1 }),
    signal: timeout(20000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${await r.text()}`);
  const j = await r.json();
  return `${j.results?.length ?? 0} result(s)`;
});

await check("ClickHouse", async () => {
  need("CLICKHOUSE_URL", "CLICKHOUSE_USER", "CLICKHOUSE_PASSWORD");
  const db = env.CLICKHOUSE_DATABASE || "alpha";
  if (!/^[a-z_][a-z0-9_]*$/.test(db)) throw new Error("CLICKHOUSE_DATABASE must be an identifier like alpha");
  const base = { url: env.CLICKHOUSE_URL, username: env.CLICKHOUSE_USER, password: env.CLICKHOUSE_PASSWORD, request_timeout: 20000 };
  const root = createClient(base);
  const one = await (await root.query({ query: "SELECT 1 AS one", format: "JSONEachRow" })).json();
  if (one[0]?.one !== 1) throw new Error("SELECT 1 did not return 1");
  await root.command({ query: `CREATE DATABASE IF NOT EXISTS ${db}` });
  await root.close();
  const client = createClient({ ...base, database: db });
  const ddl = readFileSync(join(import.meta.dirname, "../infra/clickhouse/schema.sql"), "utf8");
  for (const stmt of ddl.split(";").map((s) => s.trim()).filter(Boolean)) {
    if (stmt.split("\n").every((l) => l.trim().startsWith("--") || !l.trim())) continue;
    await client.command({ query: stmt });
  }
  const tables = await (await client.query({ query: "SHOW TABLES", format: "JSONEachRow" })).json();
  await client.close();
  return `SELECT 1 = 1; database ${db}; tables: ${tables.map((t) => t.name).join(", ")}`;
});

await check("Postgres", async () => {
  need("DATABASE_URL");
  const c = new pg.Client({ connectionString: env.DATABASE_URL, connectionTimeoutMillis: 15000 });
  await c.connect();
  const r = await c.query("SELECT 1 AS one, version() AS v");
  await c.end();
  return `SELECT 1 = ${r.rows[0].one}; ${String(r.rows[0].v).split(" ").slice(0, 2).join(" ")}`;
});

await check("Recordings (local)", async () => {
  const dir = join(import.meta.dirname, "../recordings");
  mkdirSync(dir, { recursive: true });
  const f = join(dir, ".readiness-check");
  writeFileSync(f, "ok");
  const back = readFileSync(f, "utf8");
  rmSync(f);
  if (back !== "ok") throw new Error("read back mismatch");
  return "write/read/delete ok in recordings/";
});

for (const k of ["VONAGE_API_KEY", "GITHUB_APP_ID", "RECORDINGS_BUCKET"]) {
  results.push({ name: k, ok: null, detail: env[k] ? "set" : "empty (expected for now)" });
}

for (const r of results) {
  const mark = r.ok === true ? "PASS" : r.ok === false ? "FAIL" : "----";
  console.log(`${mark}  ${r.name.padEnd(20)} ${r.detail}${r.ms ? `  (${r.ms} ms)` : ""}`);
}
process.exitCode = results.some((r) => r.ok === false) ? 1 : 0;
