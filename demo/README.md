# Demo products

Real, small products used to demo Alpha end to end (D25). Each one is its **own git repo** (nested), ignored by the outer repo through `demo/*/` in `.gitignore`. This README is the only tracked file here.

## Noteflow (`demo/noteflow/`)

A note-to-flashcards web app that uses the Alpha SDK for 5 steps and one A/B test. It contains two real problems that Alpha's testers and AI analysis should find:

1. **Scanned-PDF import spins forever.** Scanned PDFs (no text layer) go to a slow OCR endpoint; the browser aborts after 10 s, but the error is swallowed in a `catch` block (`public/app.js` → `handlePdf`), so the spinner never stops.
2. **Share is hard to find in variant A.** The `share_button` experiment puts Share inside the ⋯ menu (A) or next to the title (B).

Run it:

```bash
cd demo/noteflow && node server.mjs      # http://127.0.0.1:3100, loads the SDK from http://127.0.0.1:3300
```

Alpha's continuous analysis (D23) reads this repo's code locally (`products.repo_path`) to draft fixes as diffs; Alpha never pushes or merges.

Testers open it through Alpha with `?alpha_session=<id>`, which ties SDK step events to their session. The Alpha product row uses the public key `pk_noteflow_demo` (created by the seed script).

If the nested repo is missing after a fresh clone, copy it from the team or re-create it: the code is small and self-contained.
