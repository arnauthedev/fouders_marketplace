# Alpha

A marketplace where founders get real testers, and testers earn credits for every step they reach and for insightful feedback. Built for the Big Berlin Hack (Almedia, "A Marketplace from Zero").

**Start here:** read `AGENTS.md`, then `docs/SPEC.md`, `docs/FLOWS.md` and `docs/PLAN.md`.

## Run it locally

Secrets live in `.env.local` (gitignored; template `.env.example`). Node 22 and pnpm (repo-local store) are required.

```bash
pnpm install                     # dependencies into ./node_modules, store in ./.pnpm-store
pnpm check                       # readiness check: Gemini, Gradium, Tavily, ClickHouse, Postgres, recordings/
pnpm --filter web db:migrate     # Postgres + ClickHouse schema (idempotent)
pnpm --filter web seed           # sample data for the demo (all marked sample)
pnpm --filter web seed:engine       # 20 FAKE testers + 2 FAKE founders to demo matching (sign in as engine-founder-1@sample.alpha-demo.dev)
pnpm --filter web test              # unit tests for the matching engine (filters, scoring, cohort, budget)
pnpm --filter web seed:recordings  # sample screen clips of Noteflow (needs the demo running on :3100)
pnpm dev                         # http://127.0.0.1:3300  (port 3000 is used by another project on this Mac)
node demo/noteflow/server.mjs    # demo founder product on http://127.0.0.1:3100
```

Sign-in uses email magic links; without a mail provider the link is shown on screen (D27).

## Layout

```
apps/web/            Next.js app: landing, founder app, tester app, docs, stats, API routes
  server.mjs         custom server (Next + WebSocket bridge for Gradium voice), binds 127.0.0.1
  server/ws.mjs      realtime STT and voice interviewer bridge
  lib/               db, auth, ClickHouse, Gemini/Tavily/Gradium clients, storage, credits, matching, AI
  db/schema.sql      Postgres schema
packages/sdk/        alpha.js: the snippet founders embed (steps, A/B variants, events)
infra/clickhouse/    ClickHouse tables
demo/noteflow/       demo founder product (own git repo, see demo/README.md)
scripts/             check-services.mjs, shot.mjs (headless screenshots)
recordings/          local session recordings (gitignored, D19)
```
