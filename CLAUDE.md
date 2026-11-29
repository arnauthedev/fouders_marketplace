@AGENTS.md

## Claude Code notes

- Permission rules live in `.claude/settings.json` (copied from `docs/claude-settings.json` at first-time setup). They ask before Homebrew, sudo, global installs, corepack, piped install scripts and tunnels, and block reads of `~/.ssh`, `~/.aws` and `.env`.
- A `UserPromptSubmit` hook lists inbox items that are not `build-later`, so new handoffs from the research chat show up automatically.
- The user may follow or steer this session from the Claude app with Remote Control (`claude --rc`); keep progress visible with short status replies in the format from AGENTS.md.
