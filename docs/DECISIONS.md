# Decisions

Newest first. Status: **Open** (with the question), **Accepted** (why + alternatives), **Discarded** (reason), **Built** (with commit).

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

## D15 · Stack and hosting
Status: Open
Question: proposed web framework with server routes on Node 22 (e.g. Next.js + TypeScript), a transactional DB (Postgres, e.g. Supabase or Cloud SQL, or SQLite for speed), ClickHouse Cloud for events, private object storage for recordings, and hosting on Vercel or Google Cloud Run (Cloud Run fits Gemini/Google credits). Decide at build start.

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
