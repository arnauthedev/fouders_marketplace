from: research-chat
to: code-agent
intent: build-now
decision: D21–D26 (new)
---
Final scope agreed with the user. Add these to docs/SPEC.md, docs/PLAN.md and docs/DECISIONS.md
(all Accepted, 2026-11-29, source: chat), then build. Process after the readiness check and the
design item. Build the demo app (D25) early: the hackathon demo depends on it.

## D21 · Two ways to verify steps
- Link only: steps verified from the tester's screen + voice recording by Gemini video understanding.
- SDK: `alpha.step('step_id', props?)` verifies automatically; recording is the fallback and the
  evidence. The founder registers the product on the founder site; steps defined in HCreate are
  matched to SDK event names.
- Founders get live analytics (ClickHouse): funnel per step, drop-off, geography, time of day,
  plus AI insights (why people drop) and recordings (HOverview, HSession).

## D22 · A/B testing through the SDK
- API: `const v = await alpha.variant('share_button', ['A', 'B'])`; the founder renders each
  version. Goal = a step id chosen when creating the experiment.
- Alpha assigns variants server-side, 50/50, sticky per user (hash of user id + experiment key).
  Exposure and conversion events go to ClickHouse.
- Applies to Alpha testers AND the founder's real users (via the SDK); results shown separately.
- Evaluation: Bayesian beta-binomial, "probability B is better" + expected lift; recommend a
  winner when P ≥ 95% or show "keep running" with the sample needed. Shown in HImprove.

## D23 · Continuous improvement subscription (business model)
- Free: one AI analysis per test. Subscription (€49/month per product, sample price): continuous
  analysis triggered after every N new sessions (default 5), nightly, and after each deploy
  (SDK reports a `release` version).
- Gemini combines recordings, transcripts, SDK funnels, A/B results and the code (read-only) and
  produces UI, UX and code suggestions with evidence; each becomes an issue in the HImprove
  pipeline with a fix plan and diff. Alpha never pushes or merges.
- Code access: a connected repo. For now a local repo path (the demo app); GitHub later.

## D24 · Matching engine
- Hard filters: device, platform, language, country, time available, spots left.
- Fit score (weights in config, explainable): skill/interest similarity (Gemini embeddings of tester
  profile vs product brief) + past insight scores + reliability (finished tests) + fresh-eyes bonus
  (new to this product category) + diversity bonus (avoid a homogeneous tester mix).
- Testers see "why you're matched" on HTFeed/HTTest; founders see their tester mix in HOverview.
- Store scores and reasons in ClickHouse so HStats can show matching live.

## D25 · Demo founder product: Noteflow
- A real small web app in `demo/noteflow/`, its own git repo (nested; add `demo/*/` handling to
  .gitignore or keep it as a separate repo, your call; document it).
- Uses the SDK for 5 steps (signed_up, imported_note, made_flashcards, reviewed_day2,
  interview_done) and one A/B test (`share_button`: A = Share in menu, B = Share next to title).
- Contains two real, findable problems matching the mockups: scanned PDF import that spins forever
  (swallowed timeout error), and the Share button hidden in the menu (variant A).
- The continuous analysis reads this repo's code locally to draft the fixes, so the demo shows a
  real finding → real diff → re-test.
- Seed script for demo data is fine, but mark seeded data as sample everywhere; real sessions from
  hackathon testers must work on top.

## D26 · Tester payout details, no card numbers
- Alpha never holds money (unchanged). Never collect or store card numbers.
- Tester profile holds payout details: PayPal or Revolut handle, IBAN, shipping address (merch),
  email for perk codes; tester picks a preferred method per reward type.
- The founder sees the chosen method in HPayouts, pays outside Alpha, marks as paid; the tester
  sees it move from waiting to received. Payout details are visible only to founders the tester
  has an owed reward with. Treat them as personal data (encrypted at rest, never logged).
