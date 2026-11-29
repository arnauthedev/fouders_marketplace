# Alpha — product spec

Status: v2, 2026-11-29. Reasons for each choice are in `DECISIONS.md` (Dn references). **Screens, routes and flows: `FLOWS.md` (wins over this file where they differ). Design: v4 HeroUI (D20).** §14 holds the final scope agreed on 2026-11-29 (D21–D26), which supersedes older text above where they differ.

## 1. What it is

A two-sided marketplace.

- **Founders** (early-stage apps, websites, games, SaaS) need real users who actually use the product and tell them what to fix.
- **Testers** want to earn money by trying new products and are good at spotting problems.
- **A match** = a tester completes a founder's test: reaches the steps and submits feedback.

**Value to founders:** real usage time, step-by-step drop-off, recordings of the exact moment people got stuck, ranked problems with quotes, A/B answers, and optional code-fix suggestions.
**Value to testers:** credits for every step reached, more credits for better feedback, a first-finder bonus, levels that unlock better-paying tests.
**Alpha never holds money** (D3). Credits are a ledger; founders pay testers directly.

## 2. Core concepts

| Concept | Meaning |
|---|---|
| Credit | Unit of value. **1 credit = €0.10.** Used for every reward so testers can compare offers (D3). |
| Test | A founder's request: product link, target testers, steps, budget cap, reward type. |
| Step (milestone) | Something the tester must do in the product, each worth credits and verified (D7). |
| Session | One tester doing one test: recording, transcript, steps completed, feedback. |
| Insight score | 0–10 score of feedback usefulness on four public rules (D11). |
| First-finder bonus | Extra credits for the first tester to report an issue nobody reported before (D11). |
| Level / reputation | Tester standing from past scores and completions; unlocks better tests and a visible bonus (D12). |
| Payout | What a founder owes a tester at the end of a test, settled directly as cash or perks (D3, D4). |

## 3. Founder side

### 3.1 Create a test
1. **Paste a link** (website, web app, store link, TestFlight, itch.io).
2. **AI research** (Tavily + Gemini): reads the product, market and competitors, and drafts:
   - a one-paragraph summary of what the product is,
   - the ideal tester profile,
   - the steps (milestones) and how each one is verified,
   - the learning goals ("Is onboarding clear?", "Would you pay €6/month?"),
   - a suggested budget split.
3. **Target testers** (D13): founder chooses target users (skills, interests, devices), geography and language, or "general".
4. **Budget** (D4): a **maximum budget in credits** for N testers. Founder pays only for steps actually reached. The UI shows expected cost and maximum cost.
5. **Credit split per tester** (AI-suggested, editable): steps in the app, feedback by insight score (at most the feedback pool), first-finder bonus.
6. **Reward type** (D4): cash-value credits paid by the founder directly (default), the founder's perks (product credits, premium months, merch, future free plan) shown at their real retail value, or tester's choice.
   - Perks-only tests show an honest warning: they fill more slowly; the AI suggests adding cash.
7. **Verification level** (D7): link-only with recorded session (default), SDK, optional GitHub.
8. **Honesty check**: the AI blocks offers that overstate earnings or understate time.
9. **Publish.**

### 3.2 While the test runs
- **Fill-rate watch**: if too few testers accept, the platform suggests raising the offer. If the founder accepts, the offer rises **for everyone** (D6).
- **Live dashboard**:
  - credits earned against budget, and amount owed,
  - steps reached, with where and why people dropped off,
  - time spent in the product,
  - average insight score.
- **"What to fix first"**: problems merged across testers, ranked by how many hit them and how severe they are, with quotes, the recording moment, a suggested fix, and who found it first.
- **Ask your results**: questions answered from the testers' data ("Would they pay €6?").
- **Score review**: founder can adjust a tester's insight score within limits, with a reason the tester sees (D11).
- **Payouts**: credits owed per tester and their chosen redemption; founder marks each as paid.

### 3.3 Pro / auto-improve (subscription, D5)
- **SDK analytics** (D7): funnels, drop-off, errors, rage clicks, bot vs human traffic, all from the snippet.
- **A/B tests** (D10): split testers between two versions and compare. Small samples are shown honestly, with a probability and a recommended size (about 30 testers per version).
- **Fix and re-test**: mark a problem fixed, re-run with new testers, compare.
- **Code suggestions** (D8): with read-only GitHub access, the AI drafts GitHub issues or draft pull requests that the founder approves. Never applied automatically. Without GitHub, suggestions stay high-level.
- **Investor-ready report**: "N real users tested it; here is what they said and what we changed."

## 4. Tester side

### 4.1 Sign-up and profile
- Skills (e.g. finds bugs, design eye, copywriting), interests, devices, languages, country/city.
- Phone verification so one person has one account (Vonage, built last: D18).
- Level, reputation and average insight score, growing over time (D12).

### 4.2 Recommended tests
- The AI ranks tests for each tester (D13): founder filters first, then fit on the remaining characteristics, past scores and likelihood to finish.
- Each card shows: what the product is, "earn up to €X" split into steps / feedback / bonus, time needed and days, how it is paid (cash or perks), why the tester was matched, visible bonuses (level, scarce skill).
- **Same base offer for everyone** (D6). No hidden personalized prices.

### 4.3 Doing a test
- Steps one at a time with a live credit counter. Credits lock in when a step is verified.
- **Recorded session** (default, D7): the tester shares the screen and talks aloud while using the product (explicit consent first). **Gradium** transcribes the voice live; **Gemini** reviews the recording to confirm each step and spot struggle moments.
- With the SDK, steps are confirmed automatically by events.
- Screenshot proof only as a fallback (D7).
- Day-2 return step: a reminder at the tester's usual time.

### 4.4 Feedback with live insight score
- The tester writes or speaks feedback. An **AI voice interviewer** (Gradium voice + Gemini) can ask follow-up questions instead of a form.
- **Live score** (0–10) and the credits it is worth update as the tester adds detail.
- The **AI coach** suggests what would raise usefulness: "say which screen", "say how to repeat it", "suggest a fix".
- **Novelty check**: Gemini compares with other testers' feedback; Tavily checks whether the issue is already public (reviews, forums).
- **First-finder bonus** shown when the issue is new.
- Rule shown on screen: scored on usefulness, never on whether you liked the product.

### 4.5 Credits wallet
- Earned / waiting / paid per test, with how each total was calculated.
- Choose cash or perks where the founder allows both. Remind the founder.

## 5. Matching and marketplace health

- **Matching** (D13): hard filters from the founder, then AI ranking. Personalize who sees what first, not the price (D6).
- **Rising offer**: if a test is not filling, suggest a higher reward to the founder; when accepted it applies to everyone.
- **Founder-side growth**: no "test 10 products first" rule (D9). Optional give-to-get: a founder who tests 2 products gets 5 extra testers free. Founder referrals give both founders bonus testers.
- **Tester-side quality**: phone verification, reputation levels, minimum scores to unlock better-paying tests, fraud checks.
- **Channels**: every sign-up link carries a channel tag so the live stats page can show where people came from (judging requirement).

## 6. Insight scoring (D11)

Each feedback item is scored by Gemini against four public rules, 0–2.5 each:

| Rule | What earns points |
|---|---|
| Specific | Names the exact screen, step or element |
| Reproducible | Says how to make it happen again |
| New | Not already reported by other testers or publicly known |
| Actionable | Suggests what to change |

- Score → credits: `feedback_credits = round(score / 10 × feedback_pool)`.
- First-finder bonus: fixed credits from the bonus pool for the first report of a new merged issue.
- Never score sentiment. Negative but useful feedback can earn the maximum.
- Low-effort, copy-pasted or AI-generated text lowers the score and reputation.
- The founder may adjust within a limit, with a reason; the tester sees the reason. Repeated unfair downgrades by a founder are flagged.

## 7. Trust, anti-fraud, security

- Rewards lock once a step is verified; time and earnings estimates are honest and checked.
- Fraud checks: duplicate accounts (phone verification), impossible completion times, identical feedback across tests, bot-like sessions (SDK), AI-written text.
- Recordings and transcripts: explicit consent, private storage, visible only to the test's founder, deletion on request.
- Security (Aikido side challenge): Aikido scans our repo (code, dependencies, secrets, IaC) in CI; every route checks auth; inputs validated; LLM inputs fenced as untrusted data. Optional: Aikido-style security check of a founder's app before testers use it (roadmap).
- 2FA (Vonage): founders' login and payout actions; tester phone verification. Built last (D18).

## 8. Partner technologies (D14)

| Partner | Where it is used |
|---|---|
| **Gemini** (Google DeepMind) | Test drafting, matching, insight scoring, novelty check across testers, merging feedback into ranked problems, **video understanding of session recordings to verify steps and find struggle moments**, "ask your results", code-fix drafts. |
| **Gradium** | Realtime speech-to-text for think-aloud during sessions, and the voice AI interviewer (speech-to-text with turn detection + text-to-speech). EN, FR, DE, ES, PT. |
| **ClickHouse** | Event store: SDK events, session and step events, funnels, A/B results, fraud queries, live stats page. |
| **Tavily** | Product, market and competitor research at test creation; public novelty check of reported issues. |
| **Aikido** | Security scanning of Alpha's own repo in CI (Most Secure Build). |
| **Vonage** | Verify API for tester phone verification and 2FA on founder logins and payout actions. **Last step.** |

## 9. Data model (first version)

- `users` (id, role founder|tester, name, email, phone_verified, created_at, channel)
- `tester_profiles` (user_id, skills[], interests[], devices[], languages[], country, city, level, reputation, avg_insight)
- `tests` (id, founder_id, product_url, summary, target_filters, budget_cap_credits, tester_count, reward_type, perk_description, perk_value_eur, verification_level, status, base_offer_credits, offer_raise_pct)
- `steps` (id, test_id, order, label, credits, verification_method, day_offset)
- `sessions` (id, test_id, tester_id, status, recording_uri, transcript, started_at, finished_at, variant)
- `step_completions` (session_id, step_id, verified_by gemini_video|sdk|screenshot|founder, evidence_ref, credits, at)
- `feedback` (id, session_id, text, voice_transcript, rubric {specific, reproducible, new, actionable}, score, credits, founder_adjustment, adjustment_reason, ai_text_flag)
- `issues` (id, test_id, title, severity, count, quotes[], recording_moments[], first_finder_session_id, public_known bool, suggested_fix)
- `payouts` (test_id, tester_id, credits, method cash|perk, status owed|paid, marked_paid_at)
- `experiments` (id, product_id, key, variants[], goal_step, status) — SDK A/B (D22); exposures/conversions live in ClickHouse
- `products` (id, founder_id, name, url, sdk_key, repo_path, subscription) — a founder's registered product (D21, D23)
- `improve_issues` (id, product_id, title, kind ui|ux|code, stage found|drafted|pr_open|retesting|verified, evidence, fix_plan, diff)
- `payout_details` (tester_id, encrypted blob: paypal, revolut, iban, shipping address, perk email; preferred method per reward type) (D26)
- ClickHouse `match_scores` (ts, test_id, tester_id_hash, score, similarity, insight, reliability, fresh_eyes, diversity, reasons) (D24)
- ClickHouse `events` (ts, test_id, session_id, tester_id_hash, source sdk|session|app, type, name, props JSON, user_agent, bot_score)

## 10. Architecture (proposal, decision open: D15)

- Web app with server-side API routes (founder app, tester app, landing, live stats).
- Transactional database for users, tests, sessions, feedback, payouts.
- ClickHouse Cloud for events and analytics.
- Object storage for recordings (private, signed URLs).
- AI service layer (Gemini) with prompt files kept in the repo and fenced untrusted inputs.
- Voice: browser mic → server WebSocket bridge → Gradium STT; interviewer replies → Gradium TTS → browser.
- SDK: small JS snippet, `alpha.step('step_id')` plus automatic page views, clicks and errors → ingest API → ClickHouse.
- Public hosting for the live link judges will use (D16).

## 11. Business model (D5)

- Free: first test, up to 10 testers.
- Fee: per completed tester now; later a percentage of credits once payouts run through a licensed payment partner.
- Continuous improvement subscription (D23, €49/month per product, sample price): SDK analytics, A/B tests, continuous AI analysis, fix-and-re-test, code suggestions, investor report.
- Roadmap: investor-paid product signals (with founder consent); a second marketplace of freelancers who fix the problems testers find; products that prove retention graduate to Freecash campaigns or Almedia Link.

## 12. Out of scope this weekend

- Holding or moving money (D3). No payment processing.
- Automatic code changes without founder approval (D8).
- Hidden personalized prices (D6).

## 13. What the judges must see

- A live link that works end to end for both sides.
- Real founders and testers outside the hackathon, the matches they made, and **how many people came from each channel**.
- What first users told us and what we changed (kept as a log, shown on the live stats page).
- A short pitch: market, how we got both sides, how we make money, what's next.

## 14. Final scope (2026-11-29, D21–D26)

New screens since v1 (see FLOWS.md): **HImprove** (fix pipeline: Found → Fix drafted → PR open → Re-testing → Verified; AI fix plan + diff; draft PRs via read-only GitHub, disabled until a token is set), **HTFeed** (visual discover feed with mixed card sizes and filters), **HTTest** (test page with join options and the three consents).

- **D21 · Two ways to verify steps.** Link only: Gemini video understanding of the screen + voice recording. SDK: `alpha.step('step_id', props?)` verifies automatically, recording is fallback and evidence. Steps in HCreate are matched to SDK event names. Live ClickHouse analytics in HOverview/HSession.
- **D22 · A/B via the SDK.** `await alpha.variant('share_button', ['A','B'])`, goal = a step id. Server-side sticky 50/50 (hash of user id + key). Exposure/conversion → ClickHouse. Testers and real users shown separately. Bayesian beta-binomial: P(B better) + expected lift; winner at P ≥ 95%, else "keep running" with the sample needed. In HImprove.
- **D23 · Continuous improvement subscription.** Free: one AI analysis per test. €49/month per product: analysis after every N new sessions (default 5), nightly, after each `release`. Gemini combines recordings, transcripts, funnels, A/B results and read-only code → issues with fix plan and diff in HImprove. Alpha never pushes or merges. Code access: a local repo path now (demo app), GitHub later.
- **D24 · Matching engine.** Hard filters (device, platform, language, country, time, spots) → fit score (embeddings similarity + past insight + reliability + fresh eyes + diversity, weights in config). "Why you're matched" for testers; tester mix for founders; scores in ClickHouse for HStats.
- **D25 · Demo product Noteflow** in `demo/noteflow/` with 5 SDK steps, one A/B test and two real problems (scanned-PDF import spins forever; Share hidden in the menu in variant A).
- **D26 · Payout details, no card numbers.** PayPal/Revolut handle, IBAN, shipping address, perk email; preferred method per reward type; visible only to founders who owe that tester; encrypted at rest; never logged.
