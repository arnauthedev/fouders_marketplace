// Applies db/schema.sql (Postgres) and infra/clickhouse/schema.sql. Idempotent.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { createClient } from "@clickhouse/client";

const here = import.meta.dirname;
const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
await c.query(readFileSync(join(here, "../db/schema.sql"), "utf8"));
await c.end();
console.log("postgres: schema applied");

const ch = createClient({
  url: process.env.CLICKHOUSE_URL,
  username: process.env.CLICKHOUSE_USER,
  password: process.env.CLICKHOUSE_PASSWORD,
  database: process.env.CLICKHOUSE_DATABASE || "alpha",
});
const ddl = readFileSync(join(here, "../../../infra/clickhouse/schema.sql"), "utf8")
  .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
for (const stmt of ddl.split(";").map((s) => s.trim()).filter(Boolean)) await ch.command({ query: stmt });
await ch.close();
console.log("clickhouse: schema applied");
