-- Alpha · ClickHouse schema (database: alpha). Applied by scripts/check-services.mjs and the app on boot.
-- Every statement is idempotent.

-- All product events: SDK events (real users and testers), session and step events, app events,
-- A/B exposures and conversions. props is a JSON string.
CREATE TABLE IF NOT EXISTS events
(
    ts             DateTime64(3, 'UTC') DEFAULT now64(3),
    test_id        String,
    session_id     String,
    tester_id_hash String,
    source         LowCardinality(String),  -- sdk | session | app
    type           LowCardinality(String),  -- step | page | click | error | exposure | conversion | release | signup | match | ...
    name           String,
    props          String DEFAULT '{}',
    user_agent     String DEFAULT '',
    bot_score      Float32 DEFAULT 0,
    audience       LowCardinality(String) DEFAULT 'tester', -- tester | real (founder's own users via SDK)
    country        LowCardinality(String) DEFAULT '',
    is_sample      UInt8 DEFAULT 0
)
ENGINE = MergeTree
ORDER BY (test_id, ts);

-- Matching engine output (D24): one row per tester × test scored, with explainable parts.
CREATE TABLE IF NOT EXISTS match_scores
(
    ts             DateTime64(3, 'UTC') DEFAULT now64(3),
    test_id        String,
    tester_id_hash String,
    score          Float32,
    similarity     Float32,
    insight        Float32,
    reliability    Float32,
    fresh_eyes     Float32,
    diversity      Float32,
    reasons        String DEFAULT '[]',
    is_sample      UInt8 DEFAULT 0
)
ENGINE = MergeTree
ORDER BY (test_id, ts);
