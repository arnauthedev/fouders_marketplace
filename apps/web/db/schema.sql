-- Alpha · Postgres schema (SPEC §9, D19–D27). Idempotent: safe to run on every migrate.
-- Credits are integers. 1 credit = €0.10. Alpha never holds money (D3).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email           text NOT NULL UNIQUE,
  name            text NOT NULL DEFAULT '',
  role            text NOT NULL CHECK (role IN ('founder', 'tester')),
  channel         text NOT NULL DEFAULT 'direct',
  phone_verified  boolean NOT NULL DEFAULT false,
  is_sample       boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- Magic-link tokens (D27). Only the SHA-256 of the token is stored.
CREATE TABLE IF NOT EXISTS login_tokens (
  token_hash  text PRIMARY KEY,
  email       text NOT NULL,
  role        text NOT NULL CHECK (role IN ('founder', 'tester')),
  channel     text NOT NULL DEFAULT 'direct',
  next_path   text NOT NULL DEFAULT '/',
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS login_tokens_email ON login_tokens (email, created_at DESC);

CREATE TABLE IF NOT EXISTS tester_profiles (
  user_id             uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  skills              text[] NOT NULL DEFAULT '{}',
  interests           text[] NOT NULL DEFAULT '{}',
  devices             text[] NOT NULL DEFAULT '{}',   -- desktop | iphone | android | ipad | mac | windows
  languages           text[] NOT NULL DEFAULT '{}',   -- en | de | fr | es | pt ...
  country             text NOT NULL DEFAULT '',       -- ISO-3166 alpha-2
  city                text NOT NULL DEFAULT '',
  hours_per_week      int NOT NULL DEFAULT 2,
  bio                 text NOT NULL DEFAULT '',
  categories_tested   text[] NOT NULL DEFAULT '{}',
  level               int NOT NULL DEFAULT 1,
  reputation          int NOT NULL DEFAULT 0,
  avg_insight         numeric(4,2) NOT NULL DEFAULT 0,
  tests_finished      int NOT NULL DEFAULT 0,
  tests_started       int NOT NULL DEFAULT 0,
  embedding           real[],
  -- D26: payout details, AES-256-GCM encrypted JSON (never logged). Preferred method per reward type in clear.
  payout_enc          text,
  payout_pref         jsonb NOT NULL DEFAULT '{"cash":"paypal","perk":"email"}',
  onboarded_at        timestamptz,
  updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS products (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  founder_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name          text NOT NULL,
  url           text NOT NULL,
  category      text NOT NULL DEFAULT 'general',
  sdk_key       text NOT NULL UNIQUE,                 -- public key used by the SDK (not a secret)
  repo_path     text,                                 -- D23: local repo path (read-only) for code suggestions
  subscription  text NOT NULL DEFAULT 'free' CHECK (subscription IN ('free', 'continuous')),
  analyze_every int NOT NULL DEFAULT 5,
  last_release  text,
  is_sample     boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS products_founder ON products (founder_id);

CREATE TABLE IF NOT EXISTS tests (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  founder_id          uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id          uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  title               text NOT NULL,
  product_url         text NOT NULL,
  summary             text NOT NULL DEFAULT '',
  tester_profile      text NOT NULL DEFAULT '',
  learning_goals      jsonb NOT NULL DEFAULT '[]',
  research            jsonb NOT NULL DEFAULT '{}',    -- Tavily + Gemini notes (competitors, market)
  target_filters      jsonb NOT NULL DEFAULT '{}',    -- {devices[], languages[], countries[], skills[], general:boolean}
  platform            text NOT NULL DEFAULT 'web',    -- web | ios | android | desktop
  join_options        jsonb NOT NULL DEFAULT '[{"kind":"web"}]',
  spots               int NOT NULL DEFAULT 10 CHECK (spots BETWEEN 1 AND 500),
  budget_cap_credits  int NOT NULL CHECK (budget_cap_credits >= 0),
  feedback_pool       int NOT NULL DEFAULT 0 CHECK (feedback_pool >= 0),     -- per tester, max feedback credits
  first_finder_bonus  int NOT NULL DEFAULT 0 CHECK (first_finder_bonus >= 0),
  reward_type         text NOT NULL DEFAULT 'cash' CHECK (reward_type IN ('cash', 'perk', 'choice')),
  perk_description    text NOT NULL DEFAULT '',
  perk_value_eur      numeric(8,2) NOT NULL DEFAULT 0,
  verification_level  text NOT NULL DEFAULT 'recording' CHECK (verification_level IN ('recording', 'sdk')),
  est_minutes         int NOT NULL DEFAULT 20,
  days                int NOT NULL DEFAULT 1,
  offer_raise_pct     int NOT NULL DEFAULT 0,
  category            text NOT NULL DEFAULT 'general',
  cover               jsonb NOT NULL DEFAULT '{}',    -- {image?:string, hue?:string, emoji?:string}
  embedding           real[],
  status              text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'live', 'paused', 'closed')),
  retest_of           uuid REFERENCES tests(id) ON DELETE SET NULL,
  is_sample           boolean NOT NULL DEFAULT false,
  created_at          timestamptz NOT NULL DEFAULT now(),
  published_at        timestamptz
);
CREATE INDEX IF NOT EXISTS tests_status ON tests (status, published_at DESC);
CREATE INDEX IF NOT EXISTS tests_product ON tests (product_id);

CREATE TABLE IF NOT EXISTS steps (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id       uuid NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
  ord           int NOT NULL,
  label         text NOT NULL,
  description   text NOT NULL DEFAULT '',
  credits       int NOT NULL CHECK (credits >= 0),
  verification  text NOT NULL DEFAULT 'recording' CHECK (verification IN ('recording', 'sdk')),
  sdk_event     text,                                 -- step id the SDK sends: alpha.step('<sdk_event>')
  day_offset    int NOT NULL DEFAULT 0,
  UNIQUE (test_id, ord)
);

-- One tester doing one test.
CREATE TABLE IF NOT EXISTS sessions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id         uuid NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
  tester_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status          text NOT NULL DEFAULT 'joined' CHECK (status IN ('joined', 'live', 'feedback', 'done', 'abandoned')),
  consent         jsonb NOT NULL DEFAULT '{}',        -- {recording, rewards, time, at}
  join_option     text NOT NULL DEFAULT 'web',
  recording_key   text,                               -- storage key (D19), never a public path
  recording_mime  text,
  recording_bytes bigint NOT NULL DEFAULT 0,
  recording_deleted boolean NOT NULL DEFAULT false,
  transcript      jsonb NOT NULL DEFAULT '[]',        -- [{t: seconds, text}]
  analysis        jsonb NOT NULL DEFAULT '{}',        -- Gemini video results {steps:[], struggles:[], summary}
  analysis_status text NOT NULL DEFAULT 'none' CHECK (analysis_status IN ('none', 'pending', 'running', 'done', 'failed')),
  variant         jsonb NOT NULL DEFAULT '{}',        -- {experiment_key: variant}
  country         text NOT NULL DEFAULT '',
  founder_review  text NOT NULL DEFAULT 'none' CHECK (founder_review IN ('none', 'approved', 'disputed')),
  founder_note    text NOT NULL DEFAULT '',
  is_sample       boolean NOT NULL DEFAULT false,
  started_at      timestamptz NOT NULL DEFAULT now(),
  live_at         timestamptz,
  finished_at     timestamptz,
  UNIQUE (test_id, tester_id)
);
CREATE INDEX IF NOT EXISTS sessions_test ON sessions (test_id, started_at DESC);
CREATE INDEX IF NOT EXISTS sessions_tester ON sessions (tester_id, started_at DESC);

CREATE TABLE IF NOT EXISTS step_completions (
  session_id   uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  step_id      uuid NOT NULL REFERENCES steps(id) ON DELETE CASCADE,
  status       text NOT NULL DEFAULT 'claimed' CHECK (status IN ('claimed', 'verified', 'rejected')),
  verified_by  text CHECK (verified_by IN ('gemini_video', 'sdk', 'screenshot', 'founder')),
  evidence     jsonb NOT NULL DEFAULT '{}',           -- {t: seconds in recording, note, event_id}
  credits      int NOT NULL DEFAULT 0,
  claimed_at   timestamptz NOT NULL DEFAULT now(),
  verified_at  timestamptz,
  PRIMARY KEY (session_id, step_id)
);

CREATE TABLE IF NOT EXISTS issues (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id                  uuid NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
  title                    text NOT NULL,
  detail                   text NOT NULL DEFAULT '',
  severity                 int NOT NULL DEFAULT 2 CHECK (severity BETWEEN 1 AND 4),
  count                    int NOT NULL DEFAULT 1,
  quotes                   jsonb NOT NULL DEFAULT '[]',   -- [{session_id, text}]
  moments                  jsonb NOT NULL DEFAULT '[]',   -- [{session_id, t, label}]
  first_finder_session_id  uuid REFERENCES sessions(id) ON DELETE SET NULL,
  public_known             boolean NOT NULL DEFAULT false,
  public_source            text,
  suggested_fix            text NOT NULL DEFAULT '',
  is_sample                boolean NOT NULL DEFAULT false,
  created_at               timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS issues_test ON issues (test_id);

CREATE TABLE IF NOT EXISTS feedback (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id          uuid NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  text                text NOT NULL DEFAULT '',
  voice_transcript    jsonb NOT NULL DEFAULT '[]',     -- interview turns [{role: 'ai'|'tester', text}]
  rubric              jsonb NOT NULL DEFAULT '{}',     -- {specific, reproducible, new, actionable} 0..2.5 each
  reasons             jsonb NOT NULL DEFAULT '{}',     -- why each rule scored what it did
  score               numeric(4,2) NOT NULL DEFAULT 0,
  credits             int NOT NULL DEFAULT 0,
  first_finder        boolean NOT NULL DEFAULT false,
  first_finder_credits int NOT NULL DEFAULT 0,
  issue_ids           uuid[] NOT NULL DEFAULT '{}',
  founder_adjustment  numeric(4,2) NOT NULL DEFAULT 0,  -- within ±2 points
  adjustment_reason   text NOT NULL DEFAULT '',
  ai_text_flag        boolean NOT NULL DEFAULT false,
  created_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id)
);

-- What a founder owes a tester for one test (D3). Alpha never moves the money.
CREATE TABLE IF NOT EXISTS payouts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id         uuid NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
  tester_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  credits         int NOT NULL DEFAULT 0,
  method          text NOT NULL DEFAULT 'cash' CHECK (method IN ('cash', 'perk')),
  status          text NOT NULL DEFAULT 'owed' CHECK (status IN ('owed', 'paid')),
  reminded_at     timestamptz,
  marked_paid_at  timestamptz,
  is_sample       boolean NOT NULL DEFAULT false,
  UNIQUE (test_id, tester_id)
);

-- D22: experiments defined by SDK calls (auto-created on first alpha.variant()).
CREATE TABLE IF NOT EXISTS experiments (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id  uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  key         text NOT NULL,
  variants    text[] NOT NULL DEFAULT '{A,B}',
  goal_step   text,
  status      text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'stopped')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, key)
);

-- D23: HImprove pipeline.
CREATE TABLE IF NOT EXISTS improve_issues (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id    uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  issue_id      uuid REFERENCES issues(id) ON DELETE SET NULL,
  title         text NOT NULL,
  kind          text NOT NULL DEFAULT 'ux' CHECK (kind IN ('ui', 'ux', 'code')),
  severity      int NOT NULL DEFAULT 2,
  stage         text NOT NULL DEFAULT 'found' CHECK (stage IN ('found', 'drafted', 'pr_open', 'retesting', 'verified')),
  evidence      jsonb NOT NULL DEFAULT '[]',          -- [{kind: quote|moment|funnel|ab, text, session_id?, t?}]
  fix_plan      text NOT NULL DEFAULT '',
  diff          text NOT NULL DEFAULT '',
  files         text[] NOT NULL DEFAULT '{}',
  retest_id     uuid REFERENCES tests(id) ON DELETE SET NULL,
  is_sample     boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS improve_product ON improve_issues (product_id, created_at DESC);

-- AI analysis runs (one free per test; continuous with the subscription, D23).
CREATE TABLE IF NOT EXISTS analyses (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id  uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  test_id     uuid REFERENCES tests(id) ON DELETE CASCADE,
  trigger     text NOT NULL DEFAULT 'manual' CHECK (trigger IN ('manual', 'sessions', 'nightly', 'release')),
  status      text NOT NULL DEFAULT 'done' CHECK (status IN ('running', 'done', 'failed')),
  result      jsonb NOT NULL DEFAULT '{}',            -- {summary, findings:[], moment:{session_id,t,label}}
  sessions_seen int NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS analyses_test ON analyses (test_id, created_at DESC);

-- Public "what users told us → what we changed" log (live stats page, judging).
CREATE TABLE IF NOT EXISTS changelog (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  said        text NOT NULL,
  changed     text NOT NULL,
  who         text NOT NULL DEFAULT 'tester',
  at          timestamptz NOT NULL DEFAULT now()
);

-- Simple fixed-window rate limiting for public endpoints (login, ingest).
CREATE TABLE IF NOT EXISTS rate_limits (
  bucket      text PRIMARY KEY,
  count       int NOT NULL,
  window_end  timestamptz NOT NULL
);

-- [fork B] live session: recording parts (a page reload starts a new webm part), screenshots fallback, analysis error.
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS recording_parts jsonb NOT NULL DEFAULT '[]';   -- [{key, bytes, mime}]
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS recording_mode text NOT NULL DEFAULT 'screen';  -- screen | voice
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS analysis_error text NOT NULL DEFAULT '';
ALTER TABLE feedback ADD COLUMN IF NOT EXISTS coach jsonb NOT NULL DEFAULT '[]';
ALTER TABLE feedback ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'text';             -- voice | text

-- [fork D2] HImprove refs, sample flag on changelog
ALTER TABLE improve_issues ADD COLUMN IF NOT EXISTS ref bigserial;
ALTER TABLE improve_issues ADD COLUMN IF NOT EXISTS impact text NOT NULL DEFAULT '';
ALTER TABLE improve_issues ADD COLUMN IF NOT EXISTS why text NOT NULL DEFAULT '';
ALTER TABLE improve_issues ADD COLUMN IF NOT EXISTS pr_url text;
ALTER TABLE changelog ADD COLUMN IF NOT EXISTS is_sample boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS improve_stage ON improve_issues (product_id, stage);

-- ===== Tester onboarding, attribution and outbound sourcing (D33) =====
-- Access: every read/write is scoped by user_id in the API layer (single DB role, no RLS); admin tables are reachable only through /api/admin/*.
CREATE TABLE IF NOT EXISTS tester_onboarding (
  user_id        uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  status         text NOT NULL DEFAULT 'onboarding' CHECK (status IN ('invited','onboarding','waitlisted','active','opted_out')),
  step           text NOT NULL DEFAULT 'profile' CHECK (step IN ('profile','confirm','tools','prefs','consent','sample','done')),
  source         text NOT NULL DEFAULT 'direct',
  linkedin_url   text NOT NULL DEFAULT '',
  role           text NOT NULL DEFAULT '',
  company        text NOT NULL DEFAULT '',
  seniority      text NOT NULL DEFAULT '',
  skills         text[] NOT NULL DEFAULT '{}',
  domains        text[] NOT NULL DEFAULT '{}',
  domain_focus   text NOT NULL DEFAULT '',
  extraction     text NOT NULL DEFAULT 'none',          -- none | ok | failed (how the profile was pre-filled)
  tools          text[] NOT NULL DEFAULT '{}',
  pain_points    text[] NOT NULL DEFAULT '{}',
  categories     text[] NOT NULL DEFAULT '{}',
  hours_per_week int NOT NULL DEFAULT 2,
  formats        text[] NOT NULL DEFAULT '{}',          -- interview | usability | sdk
  timezone       text NOT NULL DEFAULT '',
  invite_candidate_id uuid,
  is_sample      boolean NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tester_onboarding_source ON tester_onboarding (source, status);

CREATE TABLE IF NOT EXISTS tester_consents (
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type         text NOT NULL CHECK (type IN ('recording','confidentiality','data_sharing','rewards')),
  accepted_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, type)
);

CREATE TABLE IF NOT EXISTS tester_sample_tasks (
  user_id       uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  response      text NOT NULL,
  score         int CHECK (score BETWEEN 1 AND 5),      -- NULL when AI scoring failed; never blocks the tester
  score_reason  text NOT NULL DEFAULT '',
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sourcing_requests (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product     text NOT NULL DEFAULT '',
  prompt      text NOT NULL,
  persona     jsonb NOT NULL DEFAULT '{}',              -- {summary, domain, topics[]}
  queries     text[] NOT NULL DEFAULT '{}',
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sourcing_candidates (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id    uuid NOT NULL REFERENCES sourcing_requests(id) ON DELETE CASCADE,
  name          text NOT NULL DEFAULT '',
  role          text NOT NULL DEFAULT '',
  company       text NOT NULL DEFAULT '',
  linkedin_url  text NOT NULL DEFAULT '',
  email         text,
  email_hash    text NOT NULL DEFAULT '',               -- survives deletion/opt-out so we never contact the same person again
  fit_score     int NOT NULL DEFAULT 0,
  fit_reason    text NOT NULL DEFAULT '',
  found_via     text NOT NULL DEFAULT '',               -- the public page we found them on (shown in the email)
  status        text NOT NULL DEFAULT 'found' CHECK (status IN ('found','approved','emailed','reminded','joined','opted_out','deleted')),
  invite_token_hash text UNIQUE,
  draft_subject text NOT NULL DEFAULT '',
  draft_body    text NOT NULL DEFAULT '',
  emailed_at    timestamptz,
  reminded_at   timestamptz,
  user_id       uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sourcing_candidates_status ON sourcing_candidates (status, emailed_at);
CREATE INDEX IF NOT EXISTS sourcing_candidates_email_hash ON sourcing_candidates (email_hash);

-- ===== Founder voice brief, push matching, invites, ratings (D34) =====
ALTER TABLE tests ADD COLUMN IF NOT EXISTS matching_mode text NOT NULL DEFAULT 'open' CHECK (matching_mode IN ('open', 'invite'));  -- invite = only matched testers, hidden from the feed
ALTER TABLE tester_onboarding ADD COLUMN IF NOT EXISTS paused boolean NOT NULL DEFAULT false;
ALTER TABLE tester_onboarding ADD COLUMN IF NOT EXISTS quality int;                  -- 0..100, NULL until there is something to base it on; updated by ratings
ALTER TABLE tester_onboarding ADD COLUMN IF NOT EXISTS embedding real[];
ALTER TABLE tester_onboarding ADD COLUMN IF NOT EXISTS embedding_hash text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS test_briefs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  founder_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  transcript    text NOT NULL DEFAULT '',            -- what the founder said or typed (+ the one follow-up answer)
  followup      text NOT NULL DEFAULT '',            -- the single follow-up question, if one was needed
  followup_answer text NOT NULL DEFAULT '',
  spec          jsonb NOT NULL DEFAULT '{}',         -- editable target spec (see lib/engine/spec.ts)
  status        text NOT NULL DEFAULT 'drafting' CHECK (status IN ('drafting', 'confirmed', 'matching', 'shortlist', 'launched', 'closed')),
  thin_pool     boolean NOT NULL DEFAULT false,
  test_id       uuid REFERENCES tests(id) ON DELETE SET NULL,
  match_error   text NOT NULL DEFAULT '',
  is_sample     boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS test_briefs_founder ON test_briefs (founder_id, created_at DESC);

CREATE TABLE IF NOT EXISTS test_matches (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  brief_id       uuid NOT NULL REFERENCES test_briefs(id) ON DELETE CASCADE,
  test_id        uuid REFERENCES tests(id) ON DELETE SET NULL,
  tester_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  score          int NOT NULL,
  breakdown      jsonb NOT NULL DEFAULT '{}',
  reason         text NOT NULL DEFAULT '',
  risk           text NOT NULL DEFAULT '',
  slot           text NOT NULL DEFAULT 'core' CHECK (slot IN ('core', 'adjacent', 'new')),
  approved       boolean NOT NULL DEFAULT false,      -- founder ticked this person (primary picks start ticked, reserves do not)
  status         text NOT NULL DEFAULT 'shortlisted' CHECK (status IN ('shortlisted', 'invited', 'accepted', 'declined', 'timed_out', 'completed', 'rated')),
  decline_reason text NOT NULL DEFAULT '',
  invited_at     timestamptz,
  responded_at   timestamptz,
  deadline_at    timestamptz,
  nudged_at      timestamptz,
  session_id     uuid REFERENCES sessions(id) ON DELETE SET NULL,
  is_sample      boolean NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (brief_id, tester_id)
);
CREATE INDEX IF NOT EXISTS test_matches_tester ON test_matches (tester_id, status);
CREATE INDEX IF NOT EXISTS test_matches_brief ON test_matches (brief_id, status);

CREATE TABLE IF NOT EXISTS tester_ratings (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id      uuid NOT NULL UNIQUE REFERENCES test_matches(id) ON DELETE CASCADE,
  founder_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tester_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating        int NOT NULL CHECK (rating BETWEEN 1 AND 5),
  tags          text[] NOT NULL DEFAULT '{}',
  note          text NOT NULL DEFAULT '',
  pilot_status  text NOT NULL DEFAULT 'none' CHECK (pilot_status IN ('none', 'offered', 'accepted', 'declined')),
  pilot_offered_at timestamptz,
  is_sample     boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tester_ratings_tester ON tester_ratings (tester_id);

CREATE TABLE IF NOT EXISTS engine_runs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  brief_id    uuid NOT NULL REFERENCES test_briefs(id) ON DELETE CASCADE,
  kind        text NOT NULL DEFAULT 'match',        -- match | refill
  inputs      jsonb NOT NULL DEFAULT '{}',          -- spec, weights, caps
  stats       jsonb NOT NULL DEFAULT '{}',          -- pool size, excluded per reason, rerank/embedding fallbacks
  results     jsonb NOT NULL DEFAULT '[]',          -- every scored tester: id, score, parts, reason, picked
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS engine_runs_brief ON engine_runs (brief_id, created_at DESC);
