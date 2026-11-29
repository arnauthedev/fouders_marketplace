# Decisions

Newest first. Status: **Open** (with the question), **Accepted** (why + alternatives), **Discarded** (reason), **Built** (with commit).

## D35 · 30-second tester demo at /demo
Status: Built · 2026-11-29 · source: user
- A public, simulated tester flow for pitching: value prop with a one-tap role, a match card ("why you"), exactly 3 guided taps in a mock invoicing app (Folio), one-tap feedback with a simulated AI score, then the reward (10+15+15 step credits + up to 20 feedback credits at 1 credit = €0.10, status "pending founder review, founder pays directly").
- Deliberately self-contained: no sign-in, no database, no AI calls, so it cannot fail on stage. It is labelled "Demo · simulated test" and nothing is stored. "Join for real" leads to `/join?src=demo` so demo visitors show up in `/admin/stats`.
- The real flows are untouched: `/join` onboarding (D33) and invited tests (D34).

## D34 · Founder voice brief, push matching engine, invites, ratings
Status: Built (not deployed) · 2026-11-29 · source: user brief, architecture confirmed in chat
- **Extends the existing tables instead of a parallel set.** A brief lives in `test_briefs` (not `tests`, whose NOT NULL columns need a product and steps). At launch the real `tests` row is created (`matching_mode = 'invite'`, hidden from the discovery feed, join route refuses it) with 3 generic steps and the reward split 60% steps / 40% feedback pool. An accepted match creates the existing `sessions` row, so recording, Gemini feedback scoring, credits and the founder session views keep working. New: `test_briefs`, `test_matches`, `tester_ratings`, `engine_runs`, plus `quality`, `paused`, `embedding` on `tester_onboarding`.
- **Engine** (`lib/engine/`): pure, unit-tested filters, scoring, cohort and budget (`pnpm --filter web test`, 24 tests); weights, caps and cohort mix in `config.ts` (40 semantic / 25 behaviour / 20 quality / 10 availability / 5 responsiveness). Gemini embeddings with keyword fallback per tester; Gemini rerank of the top 20 with a numeric fallback; minimum fit score 45 (below that nobody is shortlisted, so thin pools are reported honestly); 15% slots for unproven testers, 15% adjacent, 50% extra backups. Every run is logged (`engine_runs`, `/admin/engine`).
- **Voice:** browser PCM -> `/api/f/briefs/transcribe` -> Gradium STT. Gradium returns nothing for raw `audio/pcm`, so the server wraps it in a WAV header. Any failure falls back to typing. Exactly one follow-up question, then the founder edits the spec; the engine never runs on missing budget, persona or goal.
- **Budget:** count = budget / reward (default about €0.20 per minute). If it doesn't cover the ask, alternatives (fewer testers, lower reward, shorter test) are offered; nothing shrinks silently. No money moves; rewards are credits (D3).
- **Refill and timeouts:** a decline or timeout invites the next best backup; hourly job (`CRON_SECRET`) times out late invites, nudges once 24 h before the deadline. Demo founders only match demo testers (`is_sample`).
- **Thin pool:** "Find more testers" runs the D33 Tavily sourcing for the brief and queues people for admin review; nobody is emailed automatically.
- **Not built / stubbed:** structured founder-defined feedback questions (the test uses the existing feedback flow), email only if `SMTP_URL` is set (the in-app inbox is always the channel), Playwright tests, ClickHouse events for matches, per-test deadline editing, live deploy (D15 still open).

## D33 · Tester onboarding (/join, /invite), outbound sourcing, source attribution
Status: Built (not deployed) · 2026-11-29 · source: user brief ("Betabase" onboarding), choices confirmed in chat
- **Name stays Alpha** (D17 open); the brief's "Betabase" is not used. Extends the existing tester model: finishing onboarding fills `tester_profiles`, so testers enter the existing matching pool.
- **Sign-in: existing email magic link (D27), not LinkedIn OAuth** (no LinkedIn developer app exists). The LinkedIn URL is a profile step: Tavily extract + Gemini pre-fill, every field editable, failure falls back to manual entry. LinkedIn usually serves a login wall, so expect the manual path often.
- **Rewards copy uses Alpha credits paid by the founder** (D3), not a fixed "$50"; the consent step says the amount isn't fixed yet.
- **Outbound email is a dry run unless `SOURCING_SEND_LIVE=true` and `SMTP_URL` are set.** Cold email to individuals without prior consent is generally unlawful in Germany (UWG §7), so the founder approves each person and takes the compliance call. Sent mail always carries how we found them, a one-click opt-out (also `List-Unsubscribe`), and at most one reminder after 3 days; an hourly tick (idempotent, `CRON_SECRET`) deletes non-responders' data after 14 days. Opt-out and deletion keep only a hash of the email so nobody is contacted twice. Emails must appear in the fetched page text, never guessed.
- Tokens: `<candidate id>.<HMAC>` (invite, opt-out), nothing stored. Admin: shared password `ADMIN_PASSWORD`, signed cookie. Access control is in the API layer (every query scoped by user id), not Postgres RLS.
- Added dependency: `nodemailer` (pinned) for SMTP. New env: `ADMIN_PASSWORD`, `CRON_SECRET`, `MAIL_FROM`, `SOURCING_SEND_LIVE`, `SMTP_URL` (in `.env.example`).
- Gemini 3.x flash-lite rejects `thinkingBudget: 0` (400); onboarding calls use 256.
- Open: hosting/deploy (D15). Not built: sending magic links through SMTP, reminder copy review, ClickHouse events for onboarding.

## D32 · Stages and A/B tests come from the SDK; setup page with sections; maximum budget
Status: Built · 646853e · 2026-11-29 · source: user
- **SDK first, like analytics.** The founder adds the script tag and calls `alpha.step('name')` at each milestone and `alpha.variant('key', ['A','B'], { goal })` for experiments. Alpha detects both on its own: the setup page shows "Waiting for the first event…", then each stage pops in (ordered by the average time since a user's first step, from ClickHouse) and is added with one click; each `alpha.variant()` appears as an A/B test with its analysis. A "Copy AI prompt" button lets Claude Code / Cursor add the SDK. Link-only founders keep AI-drafted stages verified on the recording.
- **"Analyse with AI" is now optional ("Draft with AI").** The product link registers the product immediately (`POST /api/f/products`), so the SDK key exists before any test.
- **Setup page** (new test and the test's Settings tab): sections Product · Stages · Testers · Budget & rewards · Review, one at a time, with a save bar (Save draft / Publish, or Save changes with an unsaved-changes marker and Discard). Live tests can be edited; stages a tester already reached can't be removed, spots can't go below testers already in.
- **Maximum budget** is an input (€). If rewards × testers exceed it: "Fit rewards", "Lower to N testers" or "Raise maximum". Fit rounds down and gives the remainder to the feedback pool so the budget is used exactly. Publishing still refuses a test whose rewards can't be paid within the maximum.
- **Navigation:** Testing → Stage tests · A/B tests (own page, interactive variant bars + Bayesian meter; "Collecting data" until 10 people per variant) · Auto-improve (was Improve). People → Sessions · Testers & payouts.
- Fixed: SDK keys are base64url but the ingest/variant check only allowed `[A-Za-z0-9_]`, so new products' SDKs were rejected; events in one batch without timestamps now keep their order.
- Drafts are new: `tests.status = 'draft'` is not shown to testers; a draft opens on its Settings tab.

## D31 · Founder test page in four tabs, interactive charts, Ask AI with charts
Status: Built · 334e6e0 · 2026-11-29 · source: user
The test overview mixed KPIs, AI findings (twice), a fake video thumbnail, tester mix, sessions and issue status on one page. Now four tabs (`?tab=`):
- **Overview**: spent/finished/time/insight KPIs, a real funnel (joined → started → each step → feedback, drop-off and "stuck" per stage), when-they-test heatmap, a geography choropleth (Europe/World, coloured by testers), tester mix by skills and devices as bar lists, test info.
- **AI analysis**: what the AI found (+ run a new analysis), the moment to watch **playing in place**, ranked problems with "Watch the moment" clips in place, the fix pipeline (link to Improve, where the full issue view lives).
- **Sessions**: list with filters (recording, got stuck, unpaid) and a player beside it with jump-to-struggle chips.
- **Ask AI**: chat with follow-ups. Gemini answers only from this test's data and may pick **one dataset id** from a fixed list (funnel, countries, countries_by_insight, heatmap, skills, devices, issues, struggles per step, insight scores, sessions per day); the server fills the chart from its own queries, so the model never produces chart numbers or code. Question and history are fenced.
- Every chart shows exact values on hover **and keyboard focus**, and has a Table view. No chart library: hand-made with the dataviz rules (one hue for one series, rose only for drop-off/struggles).
- World map: `@svg-maps/world` (CC BY 4.0) simplified to 199 KB by `scripts/build-world-map.mjs` → `lib/geo/world.json`.
- Sample clips: `pnpm --filter web seed:recordings` records the real Noteflow demo acting out each sample tester's story (scanned-PDF spinner, hunting for Share, long answers on iPhone) and moves their struggle/transcript/issue times onto the clip. SDK stubbed while recording, files private in `recordings/`.
- Fixed while building: averages per country counted testers without feedback as 0 (`GREATEST(0, NULL)` is 0 in Postgres); sample skills used ids instead of the profile labels; sample sessions now happen in the evening.
- Rejected: a donut for devices (testers pick several devices, so it is not part of a whole); letting the model write chart specs (untrusted output driving rendering).

## D30 · Choices made while building (code-agent, 2026-11-29)
Status: Built · 71b6205…68b9e6a
- Founder audience filters are enforced on the server when a tester joins, not only in the feed (D13).
- Test pages are public so testers can share links (channel growth); joining requires sign-in.
- The first-finder bonus is paid only when the issue is new among testers and not already public (Tavily check, D11).
- Founder score adjustments are limited to ±2 points with a reason the tester sees (D11).
- A verified SDK step is written to ClickHouse by both ingest and verification; funnels count distinct sessions/users per step.
- Nightly continuous analysis has no scheduler yet: it runs when HImprove loads and the last run is over 24 h old (revisit with hosting, D15).
- Bot-like SDK events (bot score) do not verify steps.

## D29 · Gemini models: 3.x defaults
Status: Built · dcd443f, db12ca2 · 2026-11-29 · source: code-agent
Why: this API key gets 404 on every Gemini 2.5 model ("no longer available to new users"). Defaults: fast `gemini-3.5-flash-lite`, main `gemini-3.8-flash`, deep `gemini-3.1-pro-preview`, embeddings `gemini-embedding-001` (256 dims); overridable with GEMINI_MODEL_* env vars. Gemini 3 thinking counts against the output budget, so calls set a thinking budget and large output limits.

## D28 · Dev server on port 3300
Status: Built · d4535d8 · was Accepted · 2026-11-29 · source: code-agent
Why: port 3000 on this Mac is held by another project's Next server (outside this folder, left untouched). `pnpm dev` runs Alpha on 127.0.0.1:3300 and overrides APP_URL for that port; `.env.local` keeps its own value. Revisit when hosting is chosen (D15).

## D27 · Login: email magic link, link shown on screen until a mail provider is set
Status: Built · a218bb7 · was Accepted · 2026-11-29 · source: code-agent (safe default)
Why: FLOWS.md asks for email magic links, but there is no mail provider key. The server creates a single-use, 15-minute token (stored hashed). If `SMTP_URL` is set the link is emailed; otherwise (local tonight) the link is shown on screen after "Send link". Sessions are HttpOnly, SameSite=Lax cookies signed with `SESSION_SECRET`. Vonage 2FA is added on top later (D18).
Alternatives: passwords (discarded: more to secure, slower sign-up); OAuth (discarded: needs app registration tonight).

## D26 · Tester payout details, no card numbers
Status: Built · 71b6205 (encrypted payout details), HPayouts db12ca2 · was Accepted · 2026-11-29 · source: chat
Why: Alpha never holds money (D3) and must never collect card numbers. The tester profile holds payout details (PayPal or Revolut handle, IBAN, shipping address for merch, email for perk codes) and a preferred method per reward type. The founder sees the chosen method in HPayouts, pays outside Alpha and marks as paid; the tester sees waiting → received. Details are visible only to founders the tester has an owed reward with, encrypted at rest (AES-256-GCM, key derived from `SESSION_SECRET`) and never logged.

## D25 · Demo founder product: Noteflow
Status: Built · eec49aa (demo/noteflow, own repo), seed 68b9e6a · was Accepted · 2026-11-29 · source: chat
Why: the demo needs a real product with real, findable problems. `demo/noteflow/` is a small web app that uses the SDK for 5 steps (signed_up, imported_note, made_flashcards, reviewed_day2, interview_done) and one A/B test (`share_button`: A = Share in menu, B = Share next to title). It contains two real problems: scanned-PDF import that spins forever (swallowed timeout error) and the Share button hidden in the menu (variant A). The continuous analysis reads its code locally to draft fixes. Kept as its own nested git repo (ignored by the outer repo via `demo/*/`), see `demo/README.md`. Seeded demo data is marked as sample everywhere.

## D24 · Matching engine
Status: Built · 71b6205 (lib/matching.ts, scores in ClickHouse) · was Accepted · 2026-11-29 · source: chat
Why: explainable matching. Hard filters (device, platform, language, country, time available, spots left), then a fit score with weights in config: skill/interest similarity (Gemini embeddings of tester profile vs product brief) + past insight scores + reliability (finished tests) + fresh-eyes bonus (new to the category) + diversity bonus. Testers see "why you're matched" (HTFeed/HTTest); founders see their tester mix (HOverview). Scores and reasons go to ClickHouse `match_scores` so HStats shows matching live.

## D23 · Continuous improvement subscription (business model)
Status: Built · 68b9e6a (continuous analysis, fix pipeline, diffs from demo repo), billing db12ca2 · was Accepted · 2026-11-29 · source: chat
Why: recurring revenue tied to the value founders want (keep improving). Free: one AI analysis per test. Subscription (€49/month per product, sample price): continuous analysis after every N new sessions (default 5), nightly, and after each deploy (SDK `release`). Gemini combines recordings, transcripts, SDK funnels, A/B results and the code (read-only) into UI, UX and code suggestions with evidence; each becomes an issue in the HImprove pipeline with a fix plan and diff. Alpha never pushes or merges. Code access: a local repo path (the demo app) now, GitHub later. Replaces the "€29–49 Pro" range in D5.

## D22 · A/B testing through the SDK
Status: Built · eec49aa (alpha.variant, Bayesian results), shown in HImprove 68b9e6a · was Accepted · 2026-11-29 · source: chat
Why: `const v = await alpha.variant('share_button', ['A','B'])`; the founder renders each version; goal = a step id. Server-side 50/50 assignment, sticky per user (hash of user id + experiment key). Exposure and conversion events go to ClickHouse. Applies to testers and the founder's real users (shown separately). Evaluation: Bayesian beta-binomial, "probability B is better" + expected lift; winner at P ≥ 95%, else "keep running" with the sample needed. Shown in HImprove. Supersedes the two-URL split in D10.

## D21 · Two ways to verify steps
Status: Built · dcd443f, eec49aa (Gemini video verification; SDK auto-verification) · was Accepted · 2026-11-29 · source: chat
Why: link only → steps verified from the tester's screen + voice recording by Gemini video understanding. SDK → `alpha.step('step_id', props?)` verifies automatically; the recording is fallback and evidence. Steps defined in HCreate are matched to SDK event names. Founders get live ClickHouse analytics (funnel, drop-off, geography, time of day), AI insights and recordings (HOverview, HSession). Refines D7.

## D20 · Design: v4 HeroUI
Status: Built · a218bb7…68b9e6a (all 15 screens on HeroUI v3) · was Accepted · 2026-11-29 · source: chat
Why: professional, consistent, real components with theme override. Screens and flows in `docs/FLOWS.md`, exports in `docs/design/v4-heroui/`.
Alternatives: v3 custom (replaced by D20); dark multi-colour v2 (discarded: too many colours); Linear-style dark (discarded: user chose light).

## D19 · Recordings are stored on local disk behind a storage module
Status: Built · dcd443f (storage module, local driver; Gemini Files API analysis) · was Accepted · 2026-11-29 · source: chat
Why: no cloud bucket tonight. Recordings go to the gitignored `recordings/` folder through one storage interface (`put`, `getStream`, `signedUrl`, `delete`) with a local driver now and an S3-compatible driver later, chosen by env var. Nothing else touches file paths. Served only to the test's founder and the tester who made them, never by a public static path. Small: low resolution, ~1 fps screen plus audio. For analysis the file is uploaded to the Gemini Files API (temporary) and Gemini's results are stored in Postgres. `RECORDINGS_BUCKET` and `AWS_*` stay empty until a cloud driver is needed.

## D18 · Vonage verification is built last
Status: Accepted · 2026-11-29 · source: chat
Why: the user wants all other features first and Vonage (phone verification + 2FA) as the final step, so time isn't spent on it early.
Alternatives: build verification at the start (discarded: blocks the core loop).

## D17 · Product name
Status: Open
Question: keep "alpha" as the public name or choose a final brand? (Working name in the prototype: "alpha".) Earlier name "FirstTen" belonged to the pre-alpha variation.

## D16 · The product must be live on a public link
Status: Accepted · 2026-11-29 · source: chat
Why: the judges need a link to the live product used by real people. Development stays on 127.0.0.1; deployment is the one planned exception to "local first".
Update 2026-11-29: still required, but set up tomorrow morning, not tonight.

## D15 · Stack and hosting: develop locally tonight, decide hosting tomorrow morning
Status: Accepted (partly) · 2026-11-29 · source: chat
- Tonight the app runs only on the Mac, on 127.0.0.1. Nothing is exposed to the internet tonight: no tunnels, no Funnel, no deploys.
- Stack (code-agent, at build start): Next.js 16 (App Router) + TypeScript on Node 22, HeroUI v3 + Tailwind v4 (D20), pnpm workspace with a repo-local store. Postgres through `pg` with parameterized SQL only (no ORM, fewer dependencies to audit), schema in `apps/web/db/schema.sql`. Gemini via REST (`@google/genai` not needed). Input validation with zod.
- App data: Postgres on ClickHouse Cloud (AWS Frankfurt), `DATABASE_URL` in `.env.local`. Events: ClickHouse Cloud (`CLICKHOUSE_*` in `.env.local`). Secrets live in `.env.local`, not `.env`.
- **Open:** tomorrow morning the user chooses between (a) running on the Mac and exposing it with Tailscale Funnel (fixed public URL, free; Cloudflare quick tunnel as backup) or (b) a hosted service.
- Discarded for now: AWS S3 and Fly.io (no AWS account, user wants free and existing accounts), Cloudflare Workers as the host (bundle-size and CPU limits risky for Next.js with voice streaming; R2 needs a card), Render free (disk wiped on restart, so local recordings would be lost; sleeps after 15 min).

## D14 · Use all six partner technologies
Status: Accepted · 2026-11-29 · source: chat
Why: the hackathon asks for at least 4 side-challenge technologies, and each one has a natural job. Gemini = the brain (matching, scoring, merging, video verification, code drafts). Gradium = voice (think-aloud transcription, AI interviewer). ClickHouse = events and analytics. Tavily = research and public novelty checks. Aikido = securing our build. Vonage = phone verification and 2FA (last, D18).
Research: `research/partner-tech.md`.

## D13 · Matching: founder filters first, then AI
Status: Accepted · 2026-11-29 · source: chat (user)
Why: founders choose target users, geography and so on (or "general"); the platform filters by those, then the AI ranks testers on the remaining characteristics, past scores and likelihood to finish.

## D12 · Levels and reputation
Status: Accepted · 2026-11-29 · source: chat (user)
Why: top testers get first access to better-paying tests and a visible level bonus; this rewards quality and keeps good testers on the platform.

## D11 · Insight scoring with public rules and a first-finder bonus
Status: Accepted · 2026-11-29 · source: chat
Why: paying by usefulness is the core differentiator. Four public rules (specific, reproducible, new, actionable), never sentiment, so honest criticism can earn the most and the scheme isn't "paying for reviews". Founder can adjust within limits with a visible reason. First-finder bonus rewards real discovery (like bug bounties).
Alternatives: flat fee per feedback (discarded: testers rush, founders get thin feedback); founder-only scoring (discarded: slow and can feel unfair).

## D10 · A/B testing as a Pro feature
Status: Accepted · 2026-11-29 · source: chat
Why: split testers between two versions and compare steps, time, struggle points and feedback themes; the AI recommends. With small samples, show probabilities ("74% likely B is better") and recommend about 30 testers per version.

## D9 · No "test 10 products first" requirement for founders
Status: Accepted · 2026-11-29 · source: chat
Why: founders are the scarcer, paying side; extra hurdles kill sign-ups. Optional give-to-get instead (test 2 products → 5 extra testers free). Marketplace quality is protected on the tester side (verification, reputation, minimum scores).
Alternatives: mandatory 10 tests before launching (discarded: chokes the founder side).

## D8 · Code improvement: high-level by default, GitHub optional, human approves
Status: Accepted · 2026-11-29 · source: chat
Why: asking strangers for repo access on day one scares them off. Default: high-level suggestions. With optional read-only GitHub access: draft issues or draft PRs the founder approves. Never automatic changes.
Alternatives: required GitHub connection (discarded: trust barrier); auto-applied fixes (discarded: unsafe).

## D7 · Verification in three levels; recorded session is the default
Status: Accepted · 2026-11-29 · source: chat
Why: screenshot proof is easy to fake and testers are lazy about it (user's point). Level 1: link only, the tester's screen and voice are recorded and Gemini verifies each step from the recording. Level 2: the SDK confirms steps automatically and powers analytics and bot detection. Level 3: optional read-only GitHub for code suggestions.
Alternatives: screenshot proof as the main method (discarded; kept only as a fallback); SDK required (discarded: friction for non-technical founders).

## D6 · Same base offer for everyone; visible bonuses; rising offer for all
Status: Accepted · 2026-11-29 · source: chat
Why: testers compare notes; hidden prices destroy trust, and Almedia's own trouble came from people feeling misled. Visible level and scarce-skill bonuses, and when a test isn't filling the founder can raise the offer for everyone. The AI personalizes who sees which test first, not the price.
Alternatives: personalized offers by each tester's willingness to pay (discarded: fairness and trust).

## D5 · Revenue: free first test, fee per tester, Pro subscription
Status: Accepted · 2026-11-29 · source: chat
Why: free first test to remove risk; a fee per completed tester (later a percentage of credits via a payment partner); a subscription for auto-improve features (SDK analytics, A/B, fix-and-re-test, code suggestions, investor report). Investor-paid product signals stay on the roadmap (risk: founders game results if investors watch).
Alternatives: fixed price per test (discarded: rigid); VC-paid model as core (discarded for now).

## D4 · Founders choose the reward type, always with a maximum budget
Status: Accepted · 2026-11-29 · source: chat (user options evaluated)
Why: cash-value credits by default; perks (product credits, merch, future free plan) allowed and shown at real value; tester's choice possible. Always a budget cap and pay per step reached. Perks-only tests get an honest "fills slower" warning.
Alternatives: fixed amount per test (discarded: founders overpay for drop-outs); money only (discarded: excludes founders without budget).

## D3 · Alpha never holds money; credits are a ledger
Status: Accepted · 2026-11-28 · source: chat
Why: the challenge says the product must never hold anyone's money. 1 credit = €0.10; credits add up and founders pay each tester once per test, directly (PayPal/Revolut) or in perks; founders mark payouts as paid. Launch version: licensed payment partner (e.g. Stripe Connect) for top-ups and payouts.
Alternatives: founders buy platform credits now (discarded: holding money; regulated).

## D2 · Product: Alpha
Status: Accepted · 2026-11-29 · source: chat
Why: new mechanism (pay testers by insight quality, live score, first-finder bonus), close to Almedia's milestone model, both sides findable, credible startup.
Alternatives (all discarded):
- Pre-alpha "FirstTen" (rewards in founder's own credits, give-to-get as main growth): weaker tester pull; its best parts (perks option, give-to-get, AI interviewer) are folded into Alpha.
- Freecash Campaign Studio (control room for Almedia): no real users, only customer is Almedia; fits the engine challenge, not this one.
- Interview preparation marketplace: crowded (Prepfully, Exponent, Interviewing.io, Pramp), insiders hard to recruit, confidentiality issues.
- Skills/experience-share marketplace: too broad; Clarity.fm, ADPList, GrowthMentor exist; experts scarce.
- Standalone analytics + auto-code tool: not a marketplace; folded into Alpha as the SDK feature.
- Indie game playtest marketplace: superseded by the broader Alpha.
- Physical product testing (wear-and-post): unverifiable, legal risk around paid posts, logistics.
Research: `research/earlier-variations.md`, `research/competitors.md`.

## D1 · Challenge: Almedia "A Marketplace from Zero" criteria
Status: Accepted · 2026-11-28 · source: chat
Why: confirmed that the open track is judged on real use, a working product for both sides, the business, and what we learned. The Freecash decision-engine challenge (simulator) was not chosen.
Research: `research/hackathon-challenge.md`.
