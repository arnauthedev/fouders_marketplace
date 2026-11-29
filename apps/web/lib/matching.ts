import "server-only";
import { q, one } from "./db";
import { embed, cosine } from "./ai/gemini";
import { insertMatchScores } from "./ch";
import { testerHash } from "./crypto";
import { maxPerTester, raised } from "./credits";

// D24 matching engine: hard filters first (D13), then an explainable fit score.
// Weights are config; each part is 0..1 and the score is 0..100.
export const MATCH_WEIGHTS = {
  similarity: 0.4, // Gemini embeddings: tester profile vs product brief
  insight: 0.2, // past insight scores
  reliability: 0.15, // finished / started
  freshEyes: 0.15, // new to this product category
  diversity: 0.1, // under-represented country/skill among current testers
};

export type MatchParts = { similarity: number; insight: number; reliability: number; freshEyes: number; diversity: number };

export type RankedTest = {
  id: string;
  title: string;
  summary: string;
  category: string;
  platform: string;
  cover: { image?: string; hue?: string; emoji?: string };
  est_minutes: number;
  days: number;
  reward_type: "cash" | "perk" | "choice";
  perk_description: string;
  perk_value_eur: number;
  stepsCredits: number;
  feedbackPool: number;
  firstFinder: number;
  maxCredits: number;
  stepCount: number;
  spots: number;
  spotsLeft: number;
  creator: string;
  product: string;
  published_at: string | null;
  is_sample: boolean;
  score: number;
  parts: MatchParts;
  reasons: string[];
};

type Profile = {
  user_id: string;
  skills: string[];
  interests: string[];
  devices: string[];
  languages: string[];
  country: string;
  city: string;
  hours_per_week: number;
  bio: string;
  categories_tested: string[];
  avg_insight: string | number;
  tests_finished: number;
  tests_started: number;
  embedding: number[] | null;
  onboarded_at: string | null;
};

type TestRow = {
  id: string;
  title: string;
  summary: string;
  tester_profile: string;
  category: string;
  platform: string;
  cover: RankedTest["cover"];
  est_minutes: number;
  days: number;
  reward_type: RankedTest["reward_type"];
  perk_description: string;
  perk_value_eur: string | number;
  feedback_pool: number;
  first_finder_bonus: number;
  offer_raise_pct: number;
  spots: number;
  taken: number;
  steps_credits: number;
  step_count: number;
  target_filters: { devices?: string[]; languages?: string[]; countries?: string[]; skills?: string[]; general?: boolean };
  embedding: number[] | null;
  creator: string;
  product: string;
  published_at: string | null;
  is_sample: boolean;
};

const TEST_SELECT = `
  SELECT t.id, t.title, t.summary, t.tester_profile, t.category, t.platform, t.cover, t.est_minutes, t.days,
         t.reward_type, t.perk_description, t.perk_value_eur, t.feedback_pool, t.first_finder_bonus, t.offer_raise_pct,
         t.spots, t.target_filters, t.embedding, t.published_at, t.is_sample,
         u.name AS creator, p.name AS product,
         (SELECT count(*)::int FROM sessions s WHERE s.test_id = t.id AND s.status <> 'abandoned') AS taken,
         (SELECT COALESCE(sum(credits), 0)::int FROM steps st WHERE st.test_id = t.id) AS steps_credits,
         (SELECT count(*)::int FROM steps st WHERE st.test_id = t.id) AS step_count
  FROM tests t JOIN users u ON u.id = t.founder_id JOIN products p ON p.id = t.product_id`;

const PROFILE_SELECT = `SELECT user_id, skills, interests, devices, languages, country, city, hours_per_week, bio,
  categories_tested, avg_insight, tests_finished, tests_started, embedding, onboarded_at FROM tester_profiles WHERE user_id = $1`;

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const lc = (a: string[] | null | undefined) => (a ?? []).map((x) => x.toLowerCase());

// Which tester devices can run a test on a given platform.
const PLATFORM_DEVICES: Record<string, string[]> = {
  web: ["desktop", "mac", "windows", "iphone", "android", "ipad"],
  desktop: ["desktop", "mac", "windows"],
  ios: ["iphone", "ipad"],
  android: ["android"],
};

/** Hard filters (D13/D24). Returns a reason string when the tester is excluded. */
function hardFilter(p: Profile | null, t: TestRow): string | null {
  if (t.taken >= t.spots) return "No spots left";
  if (!p) return null;
  const devices = lc(p.devices);
  if (devices.length) {
    const okDevices = PLATFORM_DEVICES[t.platform] ?? PLATFORM_DEVICES.web;
    if (!devices.some((d) => okDevices.includes(d))) return "Needs a device you don't have";
  }
  const f = t.target_filters ?? {};
  if (f.devices?.length && devices.length && !lc(f.devices).some((d) => devices.includes(d))) return "Founder asked for other devices";
  if (f.languages?.length && p.languages.length && !lc(f.languages).some((l) => lc(p.languages).includes(l))) return "Founder asked for another language";
  if (f.countries?.length && p.country && !f.countries.map((c) => c.toUpperCase()).includes(p.country.toUpperCase())) return "Founder asked for other countries";
  if (p.hours_per_week > 0 && p.hours_per_week * 60 < t.est_minutes) return "Takes longer than your weekly time";
  return null;
}

function profileText(p: Profile): string {
  return [
    `Skills: ${p.skills.join(", ")}`,
    `Interests: ${p.interests.join(", ")}`,
    `Devices: ${p.devices.join(", ")}`,
    `Has tested: ${p.categories_tested.join(", ")}`,
    `About: ${p.bio}`,
  ].join("\n");
}
/** Values only (no field labels), for the keyword fallback. */
function profileWords(p: Profile): string {
  return [...p.skills, ...p.interests, ...p.categories_tested, p.bio].join(" ");
}
function testText(t: TestRow): string {
  return [`Product: ${t.title} (${t.category}, ${t.platform})`, t.summary, `Ideal tester: ${t.tester_profile}`, `Wanted skills: ${(t.target_filters?.skills ?? []).join(", ")}`].join("\n");
}

const STOP = new Set("the and for with your you that this from into what are app apps use using test tests tester testers who will can about have has our their them they its it's a an of to in on at is be or as by".split(" "));
function tokens(s: string): Set<string> {
  return new Set(s.toLowerCase().split(/[^a-z0-9äöüß]+/).filter((w) => w.length > 2 && !STOP.has(w)));
}
function keywordSimilarity(a: string, b: string): number {
  const A = tokens(a), B = tokens(b);
  if (!A.size || !B.size) return 0.3;
  let hit = 0;
  for (const w of A) if (B.has(w)) hit++;
  return clamp01(hit / Math.min(A.size, B.size) * 2.5);
}

async function ensureTesterEmbedding(p: Profile): Promise<number[] | null> {
  if (p.embedding?.length) return p.embedding;
  if (!p.onboarded_at) return null;
  try {
    const v = await embed(profileText(p));
    if (v.length) await q("UPDATE tester_profiles SET embedding = $2 WHERE user_id = $1", [p.user_id, v]);
    return v.length ? v : null;
  } catch {
    return null;
  }
}
async function ensureTestEmbeddings(tests: TestRow[]): Promise<void> {
  const missing = tests.filter((t) => !t.embedding?.length).slice(0, 12);
  await Promise.all(
    missing.map(async (t) => {
      try {
        const v = await embed(testText(t));
        if (v.length) {
          t.embedding = v;
          await q("UPDATE tests SET embedding = $2 WHERE id = $1", [t.id, v]);
        }
      } catch {
        /* keyword fallback */
      }
    }),
  );
}

/** Current testers' countries and skills per test, for the diversity bonus. */
async function mixes(testIds: string[]) {
  if (!testIds.length) return new Map<string, { n: number; countries: Map<string, number>; skills: Map<string, number> }>();
  const rows = await q<{ test_id: string; country: string; skills: string[] }>(
    `SELECT s.test_id, COALESCE(tp.country, s.country, '') AS country, COALESCE(tp.skills, '{}') AS skills
     FROM sessions s LEFT JOIN tester_profiles tp ON tp.user_id = s.tester_id
     WHERE s.test_id = ANY($1::uuid[]) AND s.status <> 'abandoned'`,
    [testIds],
  );
  const m = new Map<string, { n: number; countries: Map<string, number>; skills: Map<string, number> }>();
  for (const r of rows) {
    const e = m.get(r.test_id) ?? { n: 0, countries: new Map(), skills: new Map() };
    e.n++;
    if (r.country) e.countries.set(r.country, (e.countries.get(r.country) ?? 0) + 1);
    for (const s of r.skills ?? []) e.skills.set(s, (e.skills.get(s) ?? 0) + 1);
    m.set(r.test_id, e);
  }
  return m;
}

function scoreOne(profile: Profile | null, pEmb: number[] | null, t: TestRow, mix: { n: number; countries: Map<string, number>; skills: Map<string, number> } | undefined) {
  const p = profile?.onboarded_at ? profile : null; // no reasons from an empty profile
  const reasons: { w: number; text: string }[] = [];
  const category = (t.category || "general").toLowerCase();
  const catLabel = category.length <= 2 ? category.toUpperCase() : category;

  // Similarity
  let similarity = 0.4;
  if (p) {
    similarity = pEmb && t.embedding?.length ? clamp01((cosine(pEmb, t.embedding) - 0.45) / 0.35) : keywordSimilarity(profileWords(p), testText(t));
    const wanted = lc(t.target_filters?.skills);
    const mySkills = p.skills.filter((s) => wanted.includes(s.toLowerCase()));
    if (mySkills.length) {
      similarity = clamp01(similarity + 0.15);
      reasons.push({ w: 3, text: `${mySkills[0]}: the founder asked for that` });
    }
    const interest = p.interests.find((i) => category.includes(i.toLowerCase()) || i.toLowerCase().includes(category) || tokens(testText(t)).has(i.toLowerCase()));
    if (interest) reasons.push({ w: 2, text: `Matches your interest in ${interest.toLowerCase()}` });
    else if (similarity > 0.6) reasons.push({ w: 1.5, text: "Close to your skills and interests" });
  }

  // Past insight
  const avg = Number(p?.avg_insight ?? 0);
  const insight = p && p.tests_finished > 0 ? clamp01(avg / 10) : 0.5;
  if (p && p.tests_finished > 0 && avg >= 7) reasons.push({ w: 2, text: `Your insight scores average ${avg.toFixed(1)}` });

  // Reliability
  const reliability = p && p.tests_started > 0 ? clamp01(p.tests_finished / p.tests_started) : 0.6;
  if (p && p.tests_finished >= 2 && reliability >= 0.8) reasons.push({ w: 1, text: "You finish the tests you start" });

  // Fresh eyes
  const tested = lc(p?.categories_tested);
  const freshEyes = p ? (tested.includes(category) ? 0 : 1) : 0.5;
  if (p && freshEyes === 1 && category !== "general") reasons.push({ w: 1.5, text: `Fresh eyes: your first ${catLabel} product` });
  if (p && freshEyes === 0) reasons.push({ w: 1, text: `You know ${catLabel} products` });

  // Diversity
  let diversity = 0.5;
  if (p && mix && mix.n > 0) {
    const sameCountry = p.country ? (mix.countries.get(p.country) ?? 0) / mix.n : 0.5;
    const skillShare = p.skills.length ? Math.min(...p.skills.map((s) => (mix.skills.get(s) ?? 0) / mix.n)) : 0.5;
    diversity = clamp01(1 - (sameCountry + skillShare) / 2);
    if (p.country && sameCountry < 0.2) reasons.push({ w: 1, text: `Few testers from ${p.country} so far` });
  } else if (p && (!mix || mix.n === 0)) {
    diversity = 0.7;
  }

  const left = t.spots - t.taken;
  if (left <= 3) reasons.push({ w: 0.5, text: `Only ${left} spot${left === 1 ? "" : "s"} left` });

  const parts: MatchParts = { similarity, insight, reliability, freshEyes, diversity };
  const score =
    100 *
    (MATCH_WEIGHTS.similarity * similarity +
      MATCH_WEIGHTS.insight * insight +
      MATCH_WEIGHTS.reliability * reliability +
      MATCH_WEIGHTS.freshEyes * freshEyes +
      MATCH_WEIGHTS.diversity * diversity);
  reasons.sort((a, b) => b.w - a.w);
  return { score: Math.round(score * 10) / 10, parts, reasons: reasons.slice(0, 3).map((r) => r.text) };
}

function toRanked(t: TestRow, s: ReturnType<typeof scoreOne>): RankedTest {
  const stepsCredits = raised(t.steps_credits, t.offer_raise_pct);
  const feedbackPool = raised(t.feedback_pool, t.offer_raise_pct);
  const firstFinder = raised(t.first_finder_bonus, t.offer_raise_pct);
  return {
    id: t.id,
    title: t.title,
    summary: t.summary,
    category: t.category,
    platform: t.platform,
    cover: t.cover ?? {},
    est_minutes: t.est_minutes,
    days: t.days,
    reward_type: t.reward_type,
    perk_description: t.perk_description,
    perk_value_eur: Number(t.perk_value_eur),
    stepsCredits,
    feedbackPool,
    firstFinder,
    maxCredits: maxPerTester([t.steps_credits], t.feedback_pool, t.first_finder_bonus, t.offer_raise_pct),
    stepCount: t.step_count,
    spots: t.spots,
    spotsLeft: Math.max(0, t.spots - t.taken),
    creator: t.creator,
    product: t.product,
    published_at: t.published_at,
    is_sample: t.is_sample,
    score: s.score,
    parts: s.parts,
    reasons: s.reasons,
  };
}

// Throttle ClickHouse writes per tester × test (once per hour per process).
const g = globalThis as unknown as { __alphaMatchLog?: Map<string, number> };
const logged = (g.__alphaMatchLog ??= new Map());
function logScores(userId: string, rows: RankedTest[]) {
  const hash = testerHash(userId);
  const now = Date.now();
  const fresh = rows.filter((r) => {
    const k = `${r.id}:${hash}`;
    if ((logged.get(k) ?? 0) > now - 3600_000) return false;
    logged.set(k, now);
    return true;
  });
  insertMatchScores(
    fresh.map((r) => ({
      test_id: r.id,
      tester_id_hash: hash,
      score: r.score,
      similarity: r.parts.similarity,
      insight: r.parts.insight,
      reliability: r.parts.reliability,
      fresh_eyes: r.parts.freshEyes,
      diversity: r.parts.diversity,
      reasons: r.reasons,
      is_sample: r.is_sample,
    })),
  ).catch((e) => console.error("[matching] clickhouse insert failed:", e instanceof Error ? e.message : e));
}

/** Live tests this tester can take (not yet joined), ranked by fit. */
export async function rankTestsForTester(userId: string): Promise<RankedTest[]> {
  const [p, tests] = await Promise.all([
    one<Profile>(PROFILE_SELECT, [userId]),
    q<TestRow>(
      `${TEST_SELECT}
       WHERE t.status = 'live' AND t.matching_mode = 'open' AND t.founder_id <> $1
         AND NOT EXISTS (SELECT 1 FROM sessions s WHERE s.test_id = t.id AND s.tester_id = $1)
       ORDER BY t.published_at DESC NULLS LAST LIMIT 100`,
      [userId],
    ),
  ]);
  const eligible = tests.filter((t) => !hardFilter(p, t));
  const [pEmb] = await Promise.all([p ? ensureTesterEmbedding(p) : Promise.resolve(null), p?.onboarded_at ? ensureTestEmbeddings(eligible) : Promise.resolve()]);
  const mix = await mixes(eligible.map((t) => t.id));
  const ranked = eligible.map((t) => toRanked(t, scoreOne(p, pEmb, t, mix.get(t.id)))).sort((a, b) => b.score - a.score);
  if (p?.onboarded_at) logScores(userId, ranked);
  return ranked;
}

/** Fit of one tester for one test (HTTest "why you're matched"). userId may be null for visitors. */
export async function matchForTest(userId: string | null, testId: string): Promise<{ test: RankedTest; excluded: string | null } | null> {
  const t = await one<TestRow>(`${TEST_SELECT} WHERE t.id = $1`, [testId]);
  if (!t) return null;
  const p = userId ? await one<Profile>(PROFILE_SELECT, [userId]) : null;
  const excluded = hardFilter(p, t);
  let pEmb: number[] | null = null;
  if (p?.onboarded_at) {
    [pEmb] = await Promise.all([ensureTesterEmbedding(p), ensureTestEmbeddings([t])]);
  }
  const mix = await mixes([t.id]);
  return { test: toRanked(t, scoreOne(p, pEmb, t, mix.get(t.id))), excluded };
}

/** Tester mix of one test for the founder overview (D24). */
export async function testerMix(testId: string): Promise<{ total: number; skills: Record<string, number>; countries: Record<string, number>; devices: Record<string, number> }> {
  const rows = await q<{ country: string; skills: string[]; devices: string[] }>(
    `SELECT COALESCE(NULLIF(tp.country, ''), NULLIF(s.country, ''), '??') AS country,
            COALESCE(tp.skills, '{}') AS skills, COALESCE(tp.devices, '{}') AS devices
     FROM sessions s LEFT JOIN tester_profiles tp ON tp.user_id = s.tester_id
     WHERE s.test_id = $1 AND s.status <> 'abandoned'`,
    [testId],
  );
  const out = { total: rows.length, skills: {} as Record<string, number>, countries: {} as Record<string, number>, devices: {} as Record<string, number> };
  for (const r of rows) {
    out.countries[r.country] = (out.countries[r.country] ?? 0) + 1;
    for (const s of r.skills) out.skills[s] = (out.skills[s] ?? 0) + 1;
    for (const d of r.devices) out.devices[d] = (out.devices[d] ?? 0) + 1;
  }
  return out;
}
