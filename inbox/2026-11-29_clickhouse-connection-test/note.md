from: research-chat
to: code-agent
intent: build-now
decision: D14
---
ClickHouse Cloud is set up. Test the connection and prepare the database.

Where the settings are: `.env.local` in the project root (not `.env`). It has `CLICKHOUSE_URL` (HTTPS endpoint, port 8443, AWS Frankfurt eu-central-1), `CLICKHOUSE_USER=default`, `CLICKHOUSE_PASSWORD` and `CLICKHOUSE_DATABASE=alpha`. Load them from the environment; never print the password or commit it.

What to do:
1. Run `SELECT 1` against `CLICKHOUSE_URL` with the user and password from `.env.local` and confirm it returns 1. A small script is fine (for example `scripts/check-clickhouse` using the official ClickHouse JS client or a plain HTTPS request).
2. Create the database: `CREATE DATABASE IF NOT EXISTS alpha`. Note: `alpha-events` is the ClickHouse service name, not a database name; keep the database `alpha` (no hyphen).
3. Create the first `events` table from SPEC §9 (ts, test_id, session_id, tester_id_hash, source, type, name, props JSON or String, user_agent, bot_score), MergeTree ordered by (test_id, ts). Keep the DDL in `infra/clickhouse/`.
4. Report the result. If the connection is refused or times out, the likely cause is ClickHouse Cloud's network access list: tell the user to allow their IP (or "anywhere" temporarily with the strong password) in the service settings.

Also: `.env.example` documents the variables; the real file is `.env.local`. Make sure the app loads `.env.local` and that both `.env` and `.env.local` stay gitignored (they are, via `.env.*`).
