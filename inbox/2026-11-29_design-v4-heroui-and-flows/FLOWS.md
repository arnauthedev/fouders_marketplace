# Alpha · flows and screens (v4, HeroUI)

The final list of flows and screens for the build. The screen IDs match the design exports in
`docs/design/v4-heroui/` (file `H<Name>.dc.html`). All numbers in the mockups are sample data.

## Screens

| ID | Screen | Who | Route (suggested) | Main job |
|----|--------|-----|-------------------|----------|
| HLanding | Landing | everyone | `/` | Explain Alpha to both sides; "Get testers" and "Earn by testing" |
| HCreate | New test | founder | `/f/tests/new` | Paste link → AI drafts the steps → edit steps, rewards, budget, audience → publish |
| HOverview | Overview | founder | `/f/tests/:id` | Live funnel per step, AI findings, moment to watch, geography, time of day, sessions |
| HSession | Session deep dive | founder | `/f/sessions/:id` | One tester's recording, timeline of steps and struggles, transcript, insight score |
| HImprove | Improve | founder | `/f/improve` | SDK event health, real users vs testers, fix pipeline, AI fix draft + diff, re-test |
| HPayouts | Testers & payouts | founder | `/f/payouts` | Credits owed per tester, mark paid (cash or perk) |
| HDocs | SDK & events | developer | `/docs` | Install snippet, `alpha.step()`, events API |
| HTOnboard | Onboarding | tester | `/t/start` | Skills, devices, languages, phone check (Vonage, built last) |
| HTHome | Home (phone) | tester | `/t` | Phone version of discover: next test, streak, balance |
| HTFeed | Discover feed | tester | `/t/discover` | Visual feed: picture, creator, title, description, reward; mixed card sizes; filters |
| HTTest | Test page | tester | `/t/tests/:id` | What it is, creator, rewards breakdown, steps, how to join, consent → Start |
| HTSession | Live test | tester | `/t/tests/:id/live` | Recording on, step checklist, credits ticking, think-aloud prompts |
| HTFeedback | Voice feedback | tester | `/t/tests/:id/feedback` | Gradium voice interview, insight score with the 4 rules |
| HTRewards | Rewards | tester | `/t/rewards` | Balance, received vs waiting, level, history |
| HStats | Public stats | public, judges | `/stats` | Live marketplace numbers: matches, founders, testers, € paid |

Founder screens share the sidebar: Overview, New test, Sessions, Improve, Testers & payouts; then
SDK & events, GitHub, Public stats, Billing.

## Flow 1 · Founder

1. **HLanding** → "Get testers" → sign up (email magic link).
2. **HCreate**: paste the product link. Tavily + Gemini read the site and draft 4–6 steps, the
   target tester and suggested rewards. Founder edits steps (name, credits, verification: recording
   or SDK event), sets spots, budget and reward type (cash or perk), then publishes.
3. **HOverview** (lands here after publishing, updates live from ClickHouse):
   - funnel per step, with drop-off,
   - AI summary of findings (Gemini over all sessions),
   - "Moment to watch": the most useful clip, links to its session,
   - where testers are (country bars) and when they test (weekday × hour heatmap),
   - sessions list.
4. **HSession**: open one tester; watch the recording with the struggle markers, read the
   transcript and the insight score breakdown. Approve or dispute the credits.
5. **HImprove**: issues found move through Found → Fix drafted → PR open → Re-testing → Verified.
   Select an issue to see the AI fix plan and diff (read-only GitHub). "Open draft PR" creates a
   draft PR; nothing is merged by Alpha. "Re-test after merge" opens HCreate pre-filled with the same
   steps. Real users vs testers compares SDK funnels so the founder knows the feedback is
   representative.
6. **HPayouts**: see what is owed per tester; pay them directly outside Alpha; mark as paid.
   Alpha never holds money.

## Flow 2 · Developer (optional, makes verification automatic)

1. **HDocs**: copy the install snippet, add `alpha.step('step_id')` at each step.
2. Steps reached by testers are verified by the event, with the recording as a fallback.
3. Events from real users also feed the HImprove comparison and event health card (bots filtered).

## Flow 3 · Tester

1. **HLanding** → "Earn by testing" → **HTOnboard**: skills, devices, languages; phone check last.
2. **HTFeed** (desktop) or **HTHome** (phone): pick a product from the feed.
3. **HTTest**: read what it is and who made it, the rewards breakdown (steps + insight bonus +
   first finder), steps and time. Choose how to join: web link, TestFlight, Google Play, or a
   download. Tick the three consents (recording, how rewards work, time). "Start test".
4. **HTSession**: screen + voice recording runs; steps tick off as they are verified; credits
   count up.
5. **HTFeedback**: short voice interview; Gemini scores the feedback on the four public rules
   (specific, reproducible, new, actionable) and shows why.
6. **HTRewards**: credits land as "waiting" until the founder marks them paid, then "received".

## Flow 4 · Public / judges

**HStats**: live totals from ClickHouse (matches, founders, testers, € paid, median time to first
finding). Linked from the landing footer and the founder sidebar.

## Rules every screen follows

- Amber = money and credits only. Rose = problems and struggles only. Cobalt = insight, data and
  links. Green = success. Everything else is zinc on white.
- 1 credit = €0.10, always shown as "64 cr · €6.40" where money matters.
- Rewards never depend on whether the tester likes the product.
- Recordings are visible only to the founder of that test; testers can delete theirs.
