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

-- D33: recordings in Postgres when hosted (Render's disk is wiped on restart). Chunked so uploads append cheaply
-- and video range requests read only the chunks they need. Same access checks as before (app routes only).
CREATE TABLE IF NOT EXISTS blob_chunks (
  key   text NOT NULL,
  seq   int  NOT NULL,
  data  bytea NOT NULL,
  PRIMARY KEY (key, seq)
);
