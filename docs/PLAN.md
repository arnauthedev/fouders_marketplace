# Build plan

Final design: v4 HeroUI (D20); screens and routes in `docs/FLOWS.md`. Build in this order. Each step should end with something that works end to end. Tonight: local only (D15); the public link comes tomorrow morning (D16). The demo app Noteflow (D25) is built early (step 1b) because the demo depends on it.

1. **Foundation**: repo setup, stack per D15, auth (email login), roles founder/tester, database schema (SPEC §9), ClickHouse `events` table, channel tags on every sign-up link.
1b. **Demo product Noteflow** (D25): `demo/noteflow/` with the SDK, 5 steps, the `share_button` A/B test and the two real problems. Seed script for sample data (marked sample everywhere).
2. **Founder: create a test**: paste link → Tavily + Gemini draft (summary, tester profile, steps, goals, budget split) → edit → budget cap, reward type, verification level → honesty check → publish.
3. **Tester: profile and recommended tests**: skills, interests, devices, languages, location; ranked recommendations with "earn up to", breakdown, time, payment type, why matched, visible bonuses.
4. **Tester: recorded session**: consent → screen + mic recording → steps with live credit counter → Gradium live transcription → Gemini verifies steps from the recording → credits lock in. Screenshot fallback.
5. **Tester: feedback with live insight score**: text or voice; AI coach tips; live score and credits; novelty check (other testers + Tavily public check); first-finder bonus. Voice AI interviewer (Gradium STT/TTS + Gemini).
6. **Founder dashboard**: budget vs earned, owed, steps reached and drop-off reasons, time in product, average insight, "what to fix first" with quotes and recording moments, score review, payouts and mark as paid, "ask your results".
7. **Tester wallet**: earned / waiting / paid, breakdown, cash or perks, remind founder.
8. **Marketplace mechanics**: fill-rate watch and rising offer for everyone, levels and reputation, optional give-to-get, founder referrals.
9. **Live stats page** (public): tests completed, founders, testers, paid to testers, people per channel, "what users told us → what we changed" log.
10. **Pro features**: SDK snippet (events → ClickHouse, automatic step checks, bot score) (D21), A/B via `alpha.variant()` with Bayesian results (D22), HImprove fix pipeline with continuous analysis over the local repo (D23), matching engine with ClickHouse scores (D24), payout details (D26), GitHub draft PRs (read-only, founder approves; disabled until a token is set), investor report.
11. **Security pass**: Aikido scanning in CI, fix findings, review auth on every route, LLM input fencing.
    - **Aikido needs no key in `.env`**: it connects to the GitHub repo in its own dashboard. Connect it as soon as the repo is pushed to GitHub (before deploy, step 12), run the first scan, fix findings, and keep the clean-scan screenshot for the pitch.
12. **Deploy** the live link (D16).
13. **Last: Vonage** (D18): tester phone verification and 2FA for founder login and payout actions.

Throughout: log every change made because of user feedback (it feeds the live stats page and the pitch).
