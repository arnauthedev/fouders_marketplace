from: research-chat
to: code-agent
intent: build-now
---
Before building, check everything needed is in place. Do this first, then report, then build.

1. Read AGENTS.md, docs/ and every inbox item. List anything missing or contradictory
   (spec vs FLOWS.md vs decisions) and resolve it with the newest source (FLOWS.md and D19/D20 win).
2. Test each service with the smallest possible call, never printing a secret
   (add `scripts/check-services.ts` or similar, run it, keep it for later):
   - Gemini: list models or a one-word generate.
   - Gradium: the cheapest authenticated call (e.g. list voices or a 1-second TTS).
   - Tavily: one search with max_results 1.
   - ClickHouse: `SELECT 1`, then create database `alpha` and the events table
     (see the clickhouse-connection-test item).
   - Postgres (DATABASE_URL): connect and `SELECT 1`.
   - Local recordings folder: create `recordings/` (gitignored) and write/read a test file.
3. Expected empty, not blockers:
   - Vonage: built last.
   - GitHub app: Improve shows AI drafts; "Open draft PR" disabled until a token is set.
   - RECORDINGS_BUCKET and AWS keys: recordings are local tonight (D19).
   - Aikido needs no key in .env: it connects to the GitHub repo in its own dashboard. Add a
     short note to docs/PLAN.md on when to connect it (once the repo is on GitHub).
4. Report in the reply format: what passed, what failed with the error (no secrets), what you
   assumed. Then start building in PLAN.md order.
