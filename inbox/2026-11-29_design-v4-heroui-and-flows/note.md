from: research-chat
to: code-agent
intent: build-now
decision: new D20 (final design: v4 HeroUI)
---
The final design and the exact flows and screens.

- `FLOWS.md` → move to `docs/FLOWS.md`. It lists every screen (ID, route, job) and the four flows
  (founder, developer, tester, public). Build the UI from it.
- `v4-heroui/` → move to `docs/design/v4-heroui/` (15 screen exports + README with the tokens).
  Move the old `docs/design/alpha-prototype/` (v1, outdated) into `_to_delete/` and update
  `docs/design/README.md` to point to v4.
- Add D20 to `docs/DECISIONS.md`: "Design: v4 HeroUI. Accepted. Why: professional, consistent,
  real components with theme override. Alternatives: v3 custom (replaced by D20), dark multi-colour
  v2 (discarded: too many colours), Linear-style dark (discarded: user chose light)."
- Use real HeroUI v3 components, accent overridden to cobalt (see the README). Routes in FLOWS.md
  are suggestions; keep them if nothing in the code contradicts them.
- New screens since the earlier spec: HImprove (fix pipeline, draft PRs via read-only GitHub),
  HTFeed (visual feed), HTTest (test page with join options and consent). Add them to SPEC.md and
  PLAN.md if missing.
