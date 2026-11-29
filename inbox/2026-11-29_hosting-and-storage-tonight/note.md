from: research-chat
to: code-agent
intent: build-now
decision: D15, D16, D19
---
Decisions for tonight's build. Add them to `docs/DECISIONS.md` (update D15 and D16, add D19) and follow them.

**D15 · Stack and hosting: develop locally tonight, decide hosting tomorrow morning**
Status: Accepted (partly) · 2026-11-29 · source: chat
- Tonight the app runs only on the Mac, on 127.0.0.1. **Nothing is exposed to the internet tonight**: no tunnels, no Funnel, no deploys.
- App data: Postgres on ClickHouse Cloud (AWS Frankfurt), `DATABASE_URL` in `.env.local` (the user is creating it; if still empty, tell the user and work with a local fallback only until it's filled). Events: ClickHouse Cloud (`CLICKHOUSE_*` in `.env.local`).
- Tomorrow morning the user chooses between (a) running on the Mac and exposing it with **Tailscale Funnel** (fixed public URL, free; Cloudflare quick tunnel as backup) or (b) a hosted service. Keep this decision Open for that part.
- Discarded for now: AWS S3 and Fly.io (no AWS account, user wants free and existing accounts), Cloudflare Workers as the host (free-plan bundle-size and CPU limits are risky for a Next.js app with voice streaming; R2 needs a card), Render free (disk is wiped on restart, so local recordings would be lost; sleeps after 15 min).

**D19 · Recordings are stored on local disk behind a storage module**
Status: Accepted · 2026-11-29 · source: chat
- Save session recordings to a gitignored `recordings/` folder in the repo (already in `.gitignore`).
- All reads and writes go through one small storage interface (e.g. `put`, `getStream`, `signedUrl`, `delete`) with a **local driver** now and room for an **S3-compatible driver** later (R2/S3/GCS), selected by environment variable. Nothing else in the app should touch file paths directly.
- Recordings are served only to logged-in founders of that test (and the tester who made them), never by public static path.
- Keep recordings small: low resolution, about 1 frame per second for the screen, plus audio.
- For analysis, upload the recording to the Gemini Files API (temporary) and store Gemini's results (step verification, struggle timestamps) in Postgres.
- `RECORDINGS_BUCKET` and `AWS_*` variables stay empty until a cloud driver is needed.

**D16 update:** the live public link is still required for judging, but it is set up tomorrow morning, not tonight.

Priority tonight: a very good, fully working product end to end for both sides (see `docs/PLAN.md`), not users or deployment.
