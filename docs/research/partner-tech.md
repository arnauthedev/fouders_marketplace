# Partner technologies: what each does in Alpha

## Gemini (Google DeepMind) — the brain
- Test drafting from a pasted link (with Tavily research as input).
- Matching testers to tests (after founder filters).
- Insight scoring on the four rules; detection of low-effort or AI-written feedback.
- Novelty check across testers; merging feedback into ranked problems with quotes.
- **Video understanding of session recordings**: confirm each step was really done and mark struggle moments (timestamps the founder can jump to). This replaces screenshot proof (D7).
- "Ask your results" answers; code-fix drafts (issues / draft PRs) with GitHub connected.
- Always fence untrusted inputs (product pages, feedback, transcripts, repo content) as data.

## Gradium — voice
What Gradium offers (checked 2026-11-29): realtime streaming text-to-speech and speech-to-text over WebSocket, speech translation, instant voice cloning and voice design. STT has semantic turn detection (turn-completion predictions every 80 ms), keyword boosting and word-level timestamps; TTS and STT share one credit pool. Languages: English, French, German, Spanish, Portuguese. Served from the EU region. Python SDK (`pip install gradium`), Rust crate, Pipecat and Vapi integrations. STT WebSocket endpoint: `wss://api.gradium.ai/api/speech/asr` with an `x-api-key` header.

In Alpha:
- **Think-aloud transcription** during recorded sessions (word timestamps line up with the screen recording).
- **AI voice interviewer**: Gradium STT (turn detection decides when the tester has finished) → Gemini decides the follow-up question → Gradium TTS speaks it.
- German-speaking testers in Berlin can talk in German.

## ClickHouse — data
- `events` table: SDK events, session and step events, app events, with bot score.
- Funnels and drop-off per step, time in product, A/B comparisons, fraud queries (impossible times, duplicate patterns), live stats page (people per channel, tests completed).

## Tavily — research
- At test creation: research the product, market and competitors to draft the tester profile and steps.
- Novelty check: is a reported issue already public (app reviews, forums, Reddit)? Feeds the "new" rule.
- Optional: research a founder's competitors for the "ask your results" answers.

## Aikido — security
- Connect the repo to Aikido and scan in CI: code (SAST), dependencies, secrets, infrastructure config. Fix findings; show the clean scan in the pitch (Most Secure Build).
- Matters because Alpha stores recordings and may get read-only repo access.

## Vonage — verification (built last, D18)
- Verify API: tester phone verification at sign-up (one human, one account) and 2FA for founder login and payout actions ("Lock It Down with 2FA").

## Sources
- https://docs.gradium.ai/guides/introduction · https://gradium.ai/llm-info
- https://docs.gradium.ai/api-reference/endpoint/stt-websocket.md
- https://docs.pipecat.ai/api-reference/server/services/stt/gradium.md
- https://pypi.org/project/gradium/
