# @alpha/sdk

One small, dependency-free script that makes Alpha step verification automatic (D21), runs A/B tests (D22) and gives founders live funnels from testers and real users.

## Install

```html
<script src="https://<your-alpha-host>/sdk.js" data-key="pk_…" defer></script>
```

The public key (`pk_…`) is shown in Alpha → SDK & events. It can only send events for your own product.

## API

| Call | What it does |
|---|---|
| `alpha.step(id, props?)` | Marks a step defined in your Alpha test (`id` = the step's SDK event name). For Alpha testers it verifies the step and locks their credits. Resolves with `{ verified, credits, first }`. |
| `await alpha.variant(key, ['A','B'], { goal? })` | Sticky A/B variant, assigned server-side (hash of user id + key, 50/50). Records one exposure per user. `goal` = the step or event that counts as a conversion. |
| `alpha.track(name, props?)` | Any custom event. Also counts as a conversion if it is an experiment's goal. |
| `alpha.identify(userId)` | Optional: use your own user id instead of the anonymous one (Alpha hashes it). |
| `alpha.release(version)` | Call after each deploy; triggers a new analysis on the continuous plan (D23). |

Automatic: page views (also SPA navigation), clicks (as a short selector like `button#share.primary`, never text or input values), rage clicks (3 fast clicks on the same element), JS errors, and a bot score per event.

## Testers vs real users

Alpha opens your product for testers with `?alpha_session=<id>`. The SDK keeps that id for the tab and tags events as tester events; everything else is your real users. Founders see both, separately.

## Privacy

No keystrokes, form values, page text or screen content are captured. `props` accept only numbers, booleans and short strings (≤120 chars, ≤20 keys). Don't put personal data in props.

## Transport

Events are batched (every 2 s or 50 events) and posted as `text/plain` JSON to `/api/ingest` (no CORS preflight, no cookies). On page hide they are sent with `navigator.sendBeacon`.
