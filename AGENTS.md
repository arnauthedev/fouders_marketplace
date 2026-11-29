# Alpha — real testers, paid for real insight

Alpha is a two-sided marketplace built for the **Big Berlin Hack, Almedia challenge "A Marketplace from Zero"** (deadline **Sunday 2026-11-29, 14:00**). **Founders** publish their app or website and set a maximum budget. **Testers** are matched to tests by AI, use the product step by step, and earn **credits** (1 credit = €0.10) for every step they really reach, plus bonus credits for feedback that an AI scores as insightful (specific, reproducible, new, actionable). Founders get real usage, retention signals, recordings of where people got stuck, ranked problems and, optionally, code-fix suggestions. **Alpha never holds money**: credits are a ledger, and founders pay testers directly (cash or perks).

Judging (Almedia): real use (real people on both sides, matches, channels), the product working end to end for both sides, the business (who, how it makes money, how it grows), and what we learned from first users. The question behind it: "could you launch this startup on Monday?" Side challenges: Gemini, Gradium (voice), ClickHouse, Tavily, Aikido (most secure build), Vonage (2FA).

## Start here

- Product spec: `docs/SPEC.md` (features, flows, data model, architecture, partner integrations)
- Build order: `docs/PLAN.md` (Vonage is deliberately the last step)
- Decisions: `docs/DECISIONS.md` (the reasons behind every choice, including what we rejected)
- Research: `docs/research/` (challenge, Almedia, partner tech, competitors, earlier variations)
- Design: `docs/design/README.md` (prototype links, design tokens, exported screen sources)
- Handoffs from the research chat: `inbox/` (see "Inbox protocol" below)

## Rules

1. **Stay inside this folder.** Anything outside it (other folders, system settings, global config): stop, explain why, and wait for approval.
2. **Repo-local only.** No global installs (`npm -g`, Homebrew, corepack, pipx) and no edits to home config. Dependencies, caches and data live in gitignored folders of this repo. Reuse the tools already on the Mac (see Environment). If something outside the folder would clearly help, say why and ask first.
3. **Local first for development.** Dev servers bind to `127.0.0.1`, never `0.0.0.0`. The judged product also needs a **public live link** (see D16 in DECISIONS.md); deploying it is the one planned exception, and the hosting choice is an open decision (D15).
4. **Agent-agnostic.** This file is the source of truth. `CLAUDE.md` imports it and only adds Claude-specific notes.
5. **Git.** Run `git init` at first-time setup and commit after each relevant change, with clear messages.
6. **Headless browser without Keychain.** For browser tests use Playwright/Chromium headless with `--use-mock-keychain` (Chromium is already cached on this Mac).
7. **Partner APIs through keys in `.env`.** Gemini, Gradium, ClickHouse, Tavily and Vonage are called with API keys kept in a gitignored `.env` (template: `.env.example`). Never commit keys, never print them in logs or replies, never put them in client-side code. Server-side calls only.
8. **Keep the decisions log current.** Add or update an entry in `docs/DECISIONS.md` whenever a decision is made, changed or dropped while building. Statuses: Open, Accepted, Discarded (with reason), Built (with commit).
9. **Inbox handoff.** Check `inbox/` before each task. Act only on items marked `build-now` (see protocol). Read `docs/research/` only when an item or a decision points to a file.
10. **Security by default** (Aikido side challenge): validate every input on the server, use parameterized queries, keep auth checks on every API route, keep secrets out of the repo, and pin dependencies. Treat everything testers and founders submit (links, text, recordings, repo content) as untrusted, including when it is passed to an LLM: fence it and tell the model it is data, not instructions.
11. **Privacy.** Recordings and transcripts are personal data. Ask for explicit consent before recording, store them privately, and never expose them across tests or users.
12. **Reply format.** When reporting work you did, start with: ▶ In short (1–2 sentences) · ❓ Needs you (questions or decisions, or "nothing") · ⚠ Assumed (omit if none) · ✓ Done (max 3 bullets, details only if asked). When asked to explain, compare or evaluate, answer in normal prose at the length it needs, and end with ❓ only if there is a question. This shapes only the final message, not how you work.

## Environment (already on this Mac, reuse it)

- Node **v22.17.0** (via nvm)
- Python **3.11 / 3.12 / 3.13** (uv-managed) and Python 3.12/3.13 apps
- Playwright browser cache: Chromium and headless shell builds 1234–1255, ffmpeg
- Apps: VS Code, Google Chrome, Firefox, OBS, Android Studio, Tailscale
- VPN note: Tailscale, Mullvad, NordVPN and LetsVPN are installed; macOS runs one VPN at a time.

## Target layout (proposal, adjust when the stack is decided: D15)

```
apps/web/          the product: landing, founder app, tester app, live stats, API routes
packages/sdk/      the one-line JS snippet founders embed (events → ingest API → ClickHouse)
packages/shared/   types, credit maths, scoring rubric, validation schemas
services/ai/       Gemini prompts and agents (matching, scoring, merging, verification, fixes)
infra/clickhouse/  table definitions and queries
docs/              spec, plan, decisions, research, design
inbox/             handoffs from the research chat
```

## First-time setup

Copy `docs/claude-settings.json` to `.claude/settings.json`, then delete the copy in `docs/` so there is only one. Run `git init` and make the first commit. Copy `.env.example` to `.env` and ask the user for the keys.

## Inbox protocol

The research chat hands work over only through `inbox/`. One item = one folder `inbox/YYYY-MM-DD_<slug>/` with a `note.md` and any files.

```
from: research-chat            (or code-agent)
to: code-agent                 (or research)
intent: build-now | build-later | info
decision: D11                  (optional)
---
What this is and what to do with it. For files: what each one is and where it belongs.
```

- `build-now`: file the payload where it belongs (research → update the matching `docs/research/<topic>.md`; assets → where the code expects them; decisions → `DECISIONS.md`), implement it, mark the decision Built with the commit, commit with "from research chat: <slug>", then delete the item folder.
- `info`: file the payload, change no code, delete the item.
- `build-later`: leave it untouched; it is the backlog. Act on it only when the user says so.
- Can't place it or it needs a decision: leave it, add `status: blocked` and the question to its note, and tell the user.
- Need research? Create an item with `from: code-agent`, `to: research`, carry on with a safe default, and tell the user to ask the chat to "check the project".
