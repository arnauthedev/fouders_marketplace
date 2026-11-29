# Inbox

Handoffs between the research chat and the coding agent. One item = one folder `inbox/YYYY-MM-DD_<slug>/` holding `note.md` plus any files.

```
from: research-chat            (or code-agent)
to: code-agent                 (or research)
intent: build-now | build-later | info
decision: D11                  (optional)
---
What this is and what to do with it, in plain sentences.
For files: what each one is and where it probably belongs.
```

- **build-now**: file the payload where it belongs, implement it, mark the decision Built with the commit, commit with "from research chat: <slug>", then delete the item folder (git keeps the history).
- **info**: file the payload, change no code, delete the item.
- **build-later**: leave it here untouched. This is the backlog; act on it only when the user says so.
- **Blocked**: if an item can't be placed or needs a decision, leave it, add `status: blocked` and the question to its note, and tell the user.
- **Other direction**: when the coding agent needs research, it creates an item with `from: code-agent`, `to: research`, continues with a safe default, and the user asks the chat to "check the project".

Normally this folder holds only this README and any `build-later` items.
