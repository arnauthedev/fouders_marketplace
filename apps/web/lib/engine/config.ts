import type { CohortMix, Weights } from "./types.ts";

// The one place to tune the matching engine (D34).
export const WEIGHTS: Weights = { semantic: 0.4, behaviour: 0.25, quality: 0.2, availability: 0.1, responsiveness: 0.05 };
export const REQUIRED_CONSENTS = 4; // recording, confidentiality, data_sharing, rewards (tester_consents)
export const CONCURRENCY_CAP = 3; // max active (invited/accepted) tests per tester
export const MAX_TZ_GAP_HOURS = 6; // interviews need an overlap of working hours
export const EXCLUDE_PREVIOUSLY_MATCHED = true; // "fresh eyes": never the same tester twice for one founder
export const RERANK_TOP = 20;
export const MIN_FIT_SCORE = 45; // below this nobody is shortlisted or used as a backup: a thin pool is better than a bad match
export const COHORT: CohortMix = { core: 0.7, adjacent: 0.15, fresh: 0.15, reserveRatio: 0.5 };
export const REWARD_PER_MINUTE_EUR = 0.2; // house guidance (D6): €0.15-0.25 per minute
export const INVITE_DEADLINE_DAYS_DEFAULT = 3;
export const MAX_SHORTLIST = 40;
