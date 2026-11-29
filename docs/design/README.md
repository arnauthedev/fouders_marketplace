# Design

The screens are still being iterated in the research chat. The final versions will arrive through `inbox/`. Until then, treat this as a reference, not a pixel spec.

## Prototype

- Alpha canvas (clickable): https://claude.ai/artifact/TnSX6fy7BKgMcR8Uew1ufM
- Exported sources: `alpha-prototype/*.dc.html` (one file per screen; HTML with inline styles, and the small script block at the bottom of each file holds its sample data and interactions). Agents can't open the canvas link, so read these files.
- Earlier variations, for context only: pre-alpha https://claude.ai/artifact/CsVRKXWmCfX21iroXADyhG · Campaign Studio https://claude.ai/artifact/SkYTR2mvAfgefwhRh5jB17

| File | Screen |
|---|---|
| `Main.dc.html` | Landing: promise, example earnings breakdown, both sides, scoring rules |
| `FounderNew.dc.html` | Create a test: link + AI summary, budget, AI credit split, target testers, redemption type, expected cost |
| `Dashboard.dc.html` | Founder dashboard: spend, owed, time in app, insight, ranked problems, steps reached, testers table with score adjust and mark as paid |
| `Feed.dc.html` | Tester: recommended tests with earnings breakdown |
| `Test.dc.html` | Tester: guided test with live credit counter |
| `Feedback.dc.html` | Tester: feedback with live insight score, AI coach, first-finder bonus |
| `Wallet.dc.html` | Tester: credits earned, waiting, paid; cash or perks |
| `Stats.dc.html` | Public live stats: totals, people per channel, what we changed |

**Known gaps (the prototype predates some decisions):**
- Verification: screens still show screenshot upload. Per D7 the default is a recorded session (screen + voice) verified by Gemini.
- Missing screens: recording consent and session, voice AI interviewer, rising-offer prompt, levels and visible bonuses, A/B setup and results, SDK setup, GitHub suggestions, sign-up and profile.
- All names and numbers in the prototype are invented sample data. Never ship them as real figures.

## Design tokens (alpha)

| Token | Value | Use |
|---|---|---|
| Ground | `#F7F7F4` | Page background |
| Surface | `#FFFFFF` | Cards |
| Border | `#E2E2DB` (strong `#CACAC2`) | Card and input borders |
| Ink | `#111111` | Text, dark panels |
| Muted text | `#3D4148` (secondary `#2B2E33`) | Labels, help text |
| Money / primary | `#0B7A5C` (hover `#085C45`, tint `#E4F3EE`, on-tint `#064B38`) | Credits, earnings, primary buttons |
| Insight / AI | `#5B3FD6` (dark `#2F1F7A`, tint `#ECE8FB`, light `#B9ACF0`) | Insight score, feedback, AI coach |
| Warning | tint `#FBE7DC`, text `#7A2A0E` / `#9A3412` | Problems, drop-off |
| Pending | tint `#FFF4E5`, text `#6B3D05` | Waiting payouts |

- Fonts: **Space Grotesk** (headings, numbers; 500–700) and **Inter** (body; 400–600), from Google Fonts.
- Radii: 10–12 px for buttons and inputs, 16–20 px for cards, 999 px for pills.
- Touch targets ≥ 44 px; phone screens designed at 390 × 844; web pages fluid up to about 1200–1240 px content width.
- Colour meaning is consistent: green = money/credits, violet = insight/AI, orange = problems.
