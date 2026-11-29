# How Alpha uses each partner technology

Alpha is a two-sided marketplace: founders publish a product and a maximum budget, AI matches real testers to it, testers use it step by step while thinking aloud, and they earn credits for every step that is **verified** and for feedback that is scored as **insightful**. Founders get verified funnels, recordings with the exact moments people got stuck, ranked problems and code-fix drafts.

Each partner does one job that the marketplace can't work without. None is a demo add-on.

| Partner | Its job in Alpha | Without it |
|---|---|---|
| **Gemini** | The judge and the analyst: verifies steps from screen recordings, scores feedback, matches testers, drafts tests and fixes | No proof that a step happened, so no fair way to pay testers |
| **Gradium** | The voice: live think-aloud transcription and a spoken AI interviewer in 5 languages | Testers type instead of talk, and founders lose the "why" behind each struggle |
| **ClickHouse** | The event store: every SDK, session and marketplace event; funnels, A/B tests, heatmaps, live matching | No funnels, no A/B results, no real-users-vs-testers comparison |
| **Tavily** | The researcher: reads the founder's site and market, and checks whether a reported bug is already public | Weaker test drafts, and a first-finder bonus that could pay for known bugs |
| **Aikido** | The auditor: scans our repo (SAST + dependencies); we fixed what it found | We handle recordings, payout details and repo code with no outside check |
| **Vonage** | Planned: phone verification (one human, one tester account) and 2FA on payouts | **Not built yet** (see the Vonage section) |

---

## One tester session, five partners

```
Founder pastes a link ──► Tavily Extract + Search ──► Gemini drafts the test (steps, profile, budget split)
                                                         │
Tester signs up ──► Gemini embeddings rank tests ──► ClickHouse logs the match scores (shown live on /stats)
                                                         │
Tester starts ──► screen + mic recording ──► Gradium STT streams the think-aloud transcript
             └─► founder's SDK events ──► ClickHouse (steps, A/B exposures and conversions, bot score)
                                                         │
Tester finishes ──► Gemini watches the video: each step seen? when? where did they struggle?
                    └─► verified steps release credits (the money decision)
                                                         │
Feedback ──► Gradium voice interviewer (STT turn detection → Gemini question → Gradium TTS)
         └─► Gemini scores it on 4 public rules ──► Tavily: is this bug already public? ──► first-finder bonus
                                                         │
Founder ──► ClickHouse funnels/heatmaps + Gemini findings, "moment to watch", Ask AI with charts, fix drafts
```

---

## Gemini (Google DeepMind): best use of Gemini

**In one line:** Gemini watches every recorded test session and decides, with a timestamp as evidence, whether each paid step really happened. That decision releases the tester's credits.

Gemini runs 12 jobs, on three model tiers chosen per job (fast `flash-lite` for live interactions, `flash` for judgement, embeddings for matching; [env.ts](../apps/web/lib/env.ts)).

### 1. Video understanding is the proof of work (the core)
[session-analysis.ts](../apps/web/lib/ai/session-analysis.ts)
- When a tester finishes, up to 4 parts of the screen + microphone recording go to the **Gemini Files API**. Gemini also gets the step list, the second at which the tester pressed "done" for each step, and the think-aloud transcript.
- Gemini returns, per step: `seen`, the **second in the video** where it happens, a confidence and a note. It also returns **struggle moments** (second, label, severity, quote) and a summary.
- Steps seen with confidence ≥ 0.6 are marked `verified_by: gemini_video`. Steps the tester claimed but Gemini couldn't see are **rejected with a reason**. Then the session is settled: **Gemini's verdict decides what the tester is owed.**
- Uploaded files are deleted right after the analysis. Results live in Postgres.
- Voice-only sessions (phones) fall back to **image understanding**: one screenshot per step, checked strictly ([screenshot route](../apps/web/app/api/sessions/[id]/screenshot/route.ts)).
- The founder's session replay shows chips at Gemini's timestamps (jump to each step or struggle), so every AI claim can be checked in one click.

### 2. Insight scoring that pays for usefulness, not praise
[scoring.ts](../apps/web/lib/ai/scoring.ts)
- **Live preview while the tester talks or types** (`flash-lite`, thinking budget 0, ~20 s timeout): a score on four public rules (specific, reproducible, new, actionable; 0–2.5 each) plus up to 3 coaching tips such as "Say which screen it happened on".
- **Final score on submit:** the rubric with a one-sentence reason per rule (the tester sees why), up to 5 extracted problems (title, severity, verbatim quote, suggested fix) and a match against the issues other testers already reported.
- **Anti-gaming:** the prompt never rewards sentiment ("negative but useful feedback can score 10/10"). Gemini flags `ai_text` (generic or copy-pasted text, which cuts the score by 40%) and `low_effort`. If every problem was already known, "new" is capped.

### 3. Matching with embeddings
[matching.ts](../apps/web/lib/matching.ts) · `gemini-embedding-001`, 256 dimensions
- Tester profiles and test briefs are embedded once and cached. Cosine similarity carries 40% of the fit score, next to past insight, reliability, a fresh-eyes bonus and diversity. The result is explainable: testers see "why you're matched".

### 4. Test drafting from one link (with Tavily)
[draft.ts](../apps/web/lib/ai/draft.ts)
- From the product page and market research, Gemini drafts the whole test as validated JSON: tester profile, skills, languages, learning goals, 3–6 steps with credits and SDK event names, the feedback pool and the first-finder bonus, using a fair per-minute pay rule.
- A second Gemini call is an **honesty check** before testers see an offer: unrealistic time, misleading promises, or steps that ask for payment or documents.

### 5. The voice interviewer's brain
[server/ws.mjs](../apps/web/server/ws.mjs)
- After each spoken answer, Gemini picks the **one next question** (max 22 words) aimed at whichever of the four rules is still missing. It sees the struggle moments it found in the video and the end of the think-aloud transcript. It never asks "did you like it?".

### 6. Turning sessions into answers for the founder
[findings.ts](../apps/web/lib/ai/findings.ts), [issues.ts](../apps/web/lib/issues.ts)
- **Struggle → issue merging:** each moment Gemini saw in a video is matched to a known issue or becomes a new one. "4 of 10 testers hit this" comes from here.
- **"What the AI found":** ranked findings plus **the single most useful clip to watch**, which plays in place. If Gemini names a session that doesn't exist, the clip is dropped.
- **Ask AI with charts:** the founder chats with their test results. Gemini answers only from this test's data and may pick **one chart by dataset id** from a fixed list. The server fills the chart from its own ClickHouse and Postgres queries, so **the model never produces chart numbers or code**.

### 7. Continuous improvement and code-fix drafts (the paid plan)
[improve.ts](../apps/web/lib/ai/improve.ts)
- Gemini combines issues, struggle moments, transcripts, the ClickHouse funnel (testers vs real users), Bayesian A/B results and a read-only overview of the repo into UI, UX and code suggestions. Each comes with evidence (quotes and timestamps that are checked against real session ids) and a fix plan.
- **Fix drafting:** Gemini picks up to 4 files, then proposes exact search/replace edits. Alpha applies an edit only when its search text appears exactly once in the file, builds a unified diff and shows it to the founder. Alpha never pushes or merges.

### How we keep Gemini safe and reliable
- **Every untrusted input is fenced** (product pages, feedback, transcripts, repository files, search results) in `<untrusted>` tags, with a system rule that its content is data, never instructions ([gemini.ts](../apps/web/lib/ai/gemini.ts)).
- **Every output is JSON validated with zod**, with one retry and tolerant parsing. Every ID the model cites is checked against the database before it is used.
- Thinking budgets and output limits are set per call, so Gemini 3 thinking doesn't eat the answer.

---

## Gradium: best use of voice

**In one line:** testers think aloud while they use the product, and a spoken AI interviewer gets the details out of them afterwards, in English, German, French, Spanish or Portuguese.

### 1. Live think-aloud transcription
[live-session.tsx](../apps/web/app/t/tests/[id]/live/live-session.tsx), [pcm.ts](../apps/web/app/t/tests/[id]/live/pcm.ts), [server/ws.mjs](../apps/web/server/ws.mjs)
- An AudioWorklet in the browser resamples the microphone to **PCM16 mono 24 kHz in 80 ms frames (1,920 samples)**, the frame size Gradium's realtime STT expects.
- Frames go to our own WebSocket bridge (`/ws/stt`), which streams them to **Gradium's realtime STT WebSocket**. The API key stays on the server and never reaches the browser.
- Words stream back to the tester as they speak. Lines are cut using **Gradium's voice-activity signal** (`inactivity_prob`) plus a short silence, and each line is **timestamped against the start of the screen recording**.
- Why the timestamps matter:
  - Gemini gets them alongside the video, so "I can't find where to share this" lines up with the frame where it happened.
  - Founders see the transcript next to the replay, labelled "Gradium transcription" ([session page](../apps/web/app/f/sessions/[id]/page.tsx)).
  - For voice-only sessions on phones, the transcript is the main evidence Gemini judges.

### 2. A realtime spoken interviewer
[feedback-client.tsx](../apps/web/app/t/tests/[id]/feedback/feedback-client.tsx), `/ws/interview` in [server/ws.mjs](../apps/web/server/ws.mjs)

Most testers write "it was a bit confusing". A short spoken interview turns that into specific, reproducible feedback, which is what founders pay for. The loop:
- **Gradium TTS** speaks a question in the tester's language, with one native voice per language.
- **Gradium STT** listens. Turn detection uses Gradium's `inactivity_prob` with a 700 ms pause, so the tester doesn't press a button to finish an answer.
- **Gemini** reads the answer and chooses the next question (at most 4, in about 12 minutes).
- **Gradium TTS** speaks it, and the loop repeats.

The interview stays usable when things fail. Gemini falls back to fixed questions in each language. TTS falls back to on-screen text. The tester can switch to typing at any time.

The interview transcript goes into insight scoring, the founder's findings, Ask AI and the improvement analysis.

### Voice data handled with care
- Recording needs **explicit consent** first: the server refuses a transcription stream unless the session is live and recording consent is on record.
- WebSockets need a signed session cookie for a tester who owns that session, plus an allowed origin.
- Messages, transcription time and interview time are all capped.
- Testers can delete their recording; the transcript and feedback stay.

---

## ClickHouse: best build on ClickHouse

**In one line:** every event, from the founder's SDK, from tester sessions and from the marketplace itself, lands in one ClickHouse table that powers funnels, A/B results, stage detection, heatmaps and the live public stats page.

### Schema
[infra/clickhouse/schema.sql](../infra/clickhouse/schema.sql)
- `events`: MergeTree `ORDER BY (test_id, ts)`, with `LowCardinality` columns for source, type, audience and country. `audience` separates **Alpha testers** from the **founder's real users**, so both are measured with the same SDK.
- `match_scores`: one row per tester × test scored by the matching engine, with each part of the score and the reasons.
- Only pseudonymous IDs (HMAC hashes) go in; raw user IDs never reach ClickHouse.

### Ingest
[ingest route](../apps/web/app/api/ingest/route.ts), [sdk-server.ts](../apps/web/lib/sdk-server.ts), [packages/sdk/alpha.js](../packages/sdk/alpha.js)
- Founders add the SDK script tag to their site. It batches pages, clicks, rage clicks, errors, `alpha.step()`, `alpha.variant()` and `release` events, each with a **client-side bot score**.
- The server validates every batch with zod and clamps timestamps (no backfilling or forged history). When a step event matches an experiment's goal, the server adds a **conversion event**. The batch is written with `JSONEachRow`; SQL strings are never built.
- Marketplace events (sign-up with channel, match, published, offer raised, session live or finished, payout marked paid) go to the same table.

### What the queries power
All queries are parameterized with typed `{name:Type}` placeholders ([ch.ts](../apps/web/lib/ch.ts)).

| Feature | Query technique | File |
|---|---|---|
| Founder funnel per step (testers) | `uniqExact(session_id)` per step | [founder-queries.ts](../apps/web/lib/founder-queries.ts) |
| "When they test" heatmap | `toTimeZone(ts, 'Europe/Berlin')`, weekday × 3-hour buckets | same |
| **Automatic stage detection**: the founder adds the SDK and the stages appear in order | window function `min(ts) OVER (PARTITION BY user)` gives each step's average time since the user's first step | [sdk-detect.ts](../apps/web/lib/sdk-detect.ts) |
| A/B tests detected from `alpha.variant()` | exposures and conversions per variant | same |
| **A/B results, testers and real users separately** | CTEs for exposed and converted users, `countIf((audience, u) IN …)`, bots filtered out; then a Bayesian beta-binomial ("P(B better)") | [ab.ts](../apps/web/lib/ab.ts) |
| **Testers vs real users funnel**: does the test predict reality? | `uniqExact` per step × audience, last 7 days for real users | [improve-data.ts](../apps/web/lib/improve-data.ts) |
| Live SDK health (events in the last hour and day, bots, last release) | `countIf`, `argMaxIf(name, ts, type = 'release')` | same |
| Live matching feed on the public `/stats` page | latest `match_scores` with reasons | [stats.ts](../apps/web/lib/stats.ts) |

- These numbers also feed Gemini: the improvement analysis and Ask AI quote ClickHouse funnels and A/B results as evidence, and Ask AI charts are drawn straight from these queries.
- If ClickHouse is unreachable, the founder pages fall back to Postgres (where verified steps are kept) instead of breaking.

---

## Tavily: best use of Tavily

**In one line:** Tavily does the research a founder would otherwise skip before the test, and the duplicate check that keeps the first-finder bonus honest after it.

### 1. From one link to a researched test draft
[draft.ts](../apps/web/lib/ai/draft.ts)
- When the founder pastes a URL, two Tavily calls run in parallel:
  - **Tavily Extract** reads the product page (raw content, with images; the first good image becomes the test's cover).
  - **Tavily Search** runs a query for `<domain> alternatives competitors reviews complaints`, with Tavily's own answer included.
- Gemini writes the draft from both. The summary names the closest alternatives and **what users complain about there**, and a research note says what to check because of them. The sources are shown to the founder.
- Before anything goes to Tavily, the URL is checked server-side: http(s) only, no credentials, no private or local addresses (an SSRF guard).

### 2. The public novelty check: is this bug already known?
[scoring.ts](../apps/web/lib/ai/scoring.ts), [issues.ts](../apps/web/lib/issues.ts)
- Alpha pays a **first-finder bonus** for real discovery, like a bug bounty. A problem that no other tester has reported may still be public already.
- For each new problem in a tester's feedback (up to 3), Tavily searches `<product> <domain> <problem title>`. Gemini then judges whether the results show **this specific problem with this product** in reviews, forums or issue trackers.
- If it is public, there is **no first-finder bonus**, the issue is marked `public_known` with the source URL, and the "new" rule is capped. Testers are paid for discovering something, not for repeating a known complaint.

---

## Aikido: most secure build

**In one line:** Alpha holds screen recordings, voice, payout details and founders' source code, so security was a design rule from the first commit, and Aikido checked our work from outside.

### What Aikido found and what we did
We connected the repo to Aikido (SAST + dependency scanning). The scan of 2026-11-29 found:

| Finding | Severity | What we did |
|---|---|---|
| XSS via `window.location.href` in [login-form.tsx](../apps/web/app/login/login-form.tsx) | High | **Fixed** (commit `e1b8b44`): the client only follows a link to our own `/api/auth/callback?token=…`, never a URL taken from a response |
| Open redirect in [auth callback](../apps/web/app/api/auth/callback/route.ts) | High | **Fixed** (`e1b8b44`): `next` is validated again and the redirect is pinned to our own origin |
| `pg` prototype pollution (CVE) | Medium | **Fixed**: upgraded to `pg` 8.23.1 |
| File inclusion via `readFile` in [repo.ts](../apps/web/lib/repo.ts) and the seed scripts | High | **Reviewed and ignored with a reason.** The seed scripts are local CLI tools with no user input. `readRepoFile` rejects absolute paths and NUL bytes, resolves and `realpath`s the path, re-checks that it stays inside the repo, skips symlinks and allows only source-file extensions |
| `nanoid` DoS | Medium | Auto-ignored by Aikido (transitive dependency, not reachable from our code) |

We also patched `ws` to 8.23.1 (GHSA-96hv-2xvq-fx4p high, GHSA-58qx-3vcg-4xpx moderate). `pnpm audit` is clean.

### Secure by design (what Aikido checks, built in from the start)
- **Input validation:** every API route validates its body with zod on the server, with body size limits.
- **Injection:** Postgres via `pg` with parameterized SQL only (no ORM, fewer dependencies). ClickHouse with typed query parameters and `JSONEachRow` inserts.
- **Prompt injection:** every untrusted text sent to Gemini is fenced as data, and every model output is schema-validated and cross-checked against the database.
- **SSRF:** founder URLs pointing to private or local addresses are refused before Tavily is called.
- **Authentication:**
  - Magic-link tokens are single-use, expire after 15 minutes and are stored only as SHA-256 hashes.
  - Sessions are HMAC-signed `HttpOnly` / `SameSite=Lax` cookies, with keys derived through HKDF.
  - Every route checks role and ownership.
- **Data at rest:** tester payout details are encrypted with AES-256-GCM and shown only to a founder who owes that tester. ClickHouse holds only HMAC pseudonyms.
- **Privacy:**
  - Recording needs explicit consent and is enforced on the server.
  - Recordings are private, streamed only to that test's founder and the tester who made them, and the tester can delete them.
  - Gemini copies are deleted after analysis.
- **Abuse:** rate limits backed by Postgres (SDK ingest, Ask AI). Bot-scored events never verify a step. SDK keys are scoped to one product.
- **Transport:** WebSocket origin allowlist and security headers (`X-Frame-Options: DENY`, `nosniff`, a strict `Permissions-Policy`).
- **Secrets and dependencies:** secrets live only in a gitignored env file and all partner calls are server-side. Dependencies are pinned in the lockfile.

---

## Vonage: Lock It Down with 2FA

**Status: not built yet.** It was deliberately scheduled as the last step (D18). The key slot exists in `.env.example`, but no Vonage API is called today.

The plan, and why Alpha needs it:
- **Phone verification for testers at sign-up** (Verify API): one human, one tester account. Testers earn money per verified step, so duplicate accounts are the main fraud risk.
- **2FA for founders** on login and before payout actions (revealing a tester's payout details, marking payouts as paid).
