// Sample data for the demo (D25). Every row is is_sample = true and every name is fictional.
// Stable ids: re-running updates sample rows in place and never touches real users' sessions
// on the sample tests. Run: pnpm --filter web seed      Remove: pnpm --filter web seed:clear
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import pg from "pg";
import { createClient } from "@clickhouse/client";

const CLEAR = process.argv.includes("--clear");
const ROOT = resolve(import.meta.dirname, "../../..");
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const ch = createClient({
  url: process.env.CLICKHOUSE_URL,
  username: process.env.CLICKHOUSE_USER,
  password: process.env.CLICKHOUSE_PASSWORD,
  database: process.env.CLICKHOUSE_DATABASE || "alpha",
  request_timeout: 60_000,
});
const q = (text, params = []) => db.query(text, params).then((r) => r.rows);

// ---------- helpers ----------
const uid = (name) => {
  const h = createHash("sha1").update(`alpha-sample:${name}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
let seed = 42;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const hmacHash = (id) => createHash("sha256").update(`sample-hash:${id}`).digest("base64url").slice(0, 22);
const HOUR = 3600_000, DAY = 24 * HOUR;
const now = Date.now();
const chTs = (ms) => new Date(ms).toISOString().replace("T", " ").replace("Z", "");
// Spread over the last 14 days, weighted to evenings and weekends.
function randomTs(maxDaysAgo = 14, minDaysAgo = 0) {
  const day = minDaysAgo + Math.floor(rnd() * (maxDaysAgo - minDaysAgo));
  const hours = [9, 11, 12, 13, 17, 18, 19, 20, 20, 21, 21, 22, 22, 23];
  const d = new Date(now - day * DAY);
  d.setUTCHours(pick(hours) - 1, Math.floor(rnd() * 60), Math.floor(rnd() * 60), 0);
  return Math.min(d.getTime(), now - 60_000);
}

// ---------- clear ----------
async function clearSample() {
  // Sample users cascade to their products, tests, sessions, payouts, issues, improve issues and analyses.
  await q("DELETE FROM users WHERE is_sample = true");
  for (const t of ["payouts", "sessions", "issues", "improve_issues", "tests", "products", "changelog"]) {
    await q(`DELETE FROM ${t} WHERE is_sample = true`);
  }
  for (const t of ["events", "match_scores"]) {
    await ch.command({ query: `DELETE FROM ${t} WHERE is_sample = 1`, clickhouse_settings: { mutations_sync: "2" } }).catch(async () => {
      await ch.command({ query: `ALTER TABLE ${t} DELETE WHERE is_sample = 1`, clickhouse_settings: { mutations_sync: "2" } });
    });
  }
}
if (CLEAR) {
  await clearSample();
  console.log("sample data removed (Postgres is_sample rows, ClickHouse is_sample = 1)");
  await db.end(); await ch.close();
  process.exit(0);
}

// ---------- people ----------
async function upsertUser(key, email, name, role, channel) {
  const id = uid(`user:${key}`);
  const [row] = await q(
    `INSERT INTO users (id, email, name, role, channel, is_sample, created_at)
     VALUES ($1, $2, $3, $4, $5, true, now() - interval '12 days')
     ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, role = EXCLUDED.role, channel = EXCLUDED.channel, is_sample = true
     RETURNING id`,
    [id, email, name, role, channel],
  );
  return row.id;
}

const maya = await upsertUser("maya", "maya@sample.alpha-demo.dev", "Maya (sample)", "founder", "founder-referral");
const jonas = await upsertUser("jonas", "jonas@sample.alpha-demo.dev", "Jonas (sample)", "founder", "berlin-founders-whatsapp");
const lea = await upsertUser("lea", "lea@sample.alpha-demo.dev", "Lea (sample)", "founder", "reddit");

const TESTERS = [
  { key: "sam", name: "Sam (sample)", country: "DE", city: "Berlin", skills: ["Bug hunter", "Design eye"], interests: ["Productivity", "Health"], devices: ["desktop", "iphone"], languages: ["en", "de"], ch: "tu-berlin-discord", rep: 210, insight: 7.4, finished: 6 },
  { key: "aylin", name: "Aylin (sample)", country: "DE", city: "Berlin", skills: ["Bug hunter", "Clear writer"], interests: ["Study", "Productivity"], devices: ["desktop", "android"], languages: ["en", "de", "tr"], ch: "tu-berlin-discord", rep: 420, insight: 8.1, finished: 9 },
  { key: "ben", name: "Ben (sample)", country: "GB", city: "London", skills: ["Design eye", "Student"], interests: ["Productivity", "Dev tools"], devices: ["desktop", "mac"], languages: ["en"], ch: "reddit", rep: 160, insight: 7.0, finished: 4 },
  { key: "chloe", name: "Chloé (sample)", country: "FR", city: "Paris", skills: ["Clear writer", "Student"], interests: ["Study"], devices: ["iphone", "desktop"], languages: ["fr", "en"], ch: "reddit", rep: 90, insight: 6.2, finished: 2 },
  { key: "diego", name: "Diego (sample)", country: "ES", city: "Madrid", skills: ["Bug hunter"], interests: ["Games", "Productivity"], devices: ["android", "desktop"], languages: ["es", "en"], ch: "student-job-board", rep: 60, insight: 5.8, finished: 1 },
  { key: "emma", name: "Emma (sample)", country: "NL", city: "Amsterdam", skills: ["Design eye"], interests: ["Health", "Study"], devices: ["iphone"], languages: ["en", "nl"], ch: "uni-slack", rep: 300, insight: 7.9, finished: 7 },
  { key: "farid", name: "Farid (sample)", country: "DE", city: "Hamburg", skills: ["Developer", "Bug hunter"], interests: ["Dev tools"], devices: ["desktop", "windows"], languages: ["de", "en"], ch: "student-job-board", rep: 45, insight: 5.1, finished: 1 },
  { key: "greta", name: "Greta (sample)", country: "PL", city: "Kraków", skills: ["Student", "Clear writer"], interests: ["Study", "Productivity"], devices: ["desktop", "android"], languages: ["pl", "en"], ch: "reddit", rep: 120, insight: 6.8, finished: 3 },
  { key: "hugo", name: "Hugo (sample)", country: "PT", city: "Lisbon", skills: ["Design eye"], interests: ["Games"], devices: ["iphone", "mac"], languages: ["pt", "en"], ch: "friends", rep: 20, insight: 4.9, finished: 0 },
  { key: "ines", name: "Inès (sample)", country: "DE", city: "Berlin", skills: ["Bug hunter", "Student"], interests: ["Productivity"], devices: ["desktop", "iphone"], languages: ["de", "en", "fr"], ch: "tu-berlin-discord", rep: 250, insight: 7.6, finished: 5 },
  { key: "jan", name: "Jan (sample)", country: "DE", city: "Munich", skills: ["Developer"], interests: ["Health", "Dev tools"], devices: ["android", "desktop"], languages: ["de", "en"], ch: "uni-slack", rep: 75, insight: 6.0, finished: 2 },
];
const tester = {};
for (const t of TESTERS) {
  const id = await upsertUser(t.key, `${t.key}@sample.alpha-demo.dev`, t.name, "tester", t.ch);
  tester[t.key] = id;
  const level = t.rep >= 900 ? 5 : t.rep >= 400 ? 4 : t.rep >= 150 ? 3 : t.rep >= 50 ? 2 : 1;
  await q(
    `INSERT INTO tester_profiles (user_id, skills, interests, devices, languages, country, city, hours_per_week, bio, categories_tested,
       level, reputation, avg_insight, tests_finished, tests_started, payout_pref, onboarded_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16, now() - interval '10 days')
     ON CONFLICT (user_id) DO UPDATE SET skills = EXCLUDED.skills, interests = EXCLUDED.interests, devices = EXCLUDED.devices,
       languages = EXCLUDED.languages, country = EXCLUDED.country, city = EXCLUDED.city, bio = EXCLUDED.bio,
       categories_tested = EXCLUDED.categories_tested, level = EXCLUDED.level, reputation = EXCLUDED.reputation,
       avg_insight = EXCLUDED.avg_insight, tests_finished = EXCLUDED.tests_finished, tests_started = EXCLUDED.tests_started,
       onboarded_at = COALESCE(tester_profiles.onboarded_at, EXCLUDED.onboarded_at)`,
    [id, t.skills, t.interests, t.devices, t.languages, t.country, t.city, 3 + Math.floor(rnd() * 6),
      `Sample tester profile for the demo.`, t.interests.slice(0, 1), level, t.rep, t.insight, t.finished, t.finished + 1,
      JSON.stringify({ cash: pick(["paypal", "revolut"]), perk: "email" })],
  );
}

// ---------- products ----------
// If the SDK work already created a product with the demo key (owned by a test user), take it over.
await q(
  `UPDATE products SET founder_id = $1, is_sample = true WHERE sdk_key = 'pk_noteflow_demo' AND founder_id <> $1
     AND founder_id IN (SELECT id FROM users WHERE email LIKE 'd1-%' OR is_sample = true)`,
  [maya],
);
const existingNoteflow = (await q("SELECT id FROM products WHERE sdk_key = 'pk_noteflow_demo'"))[0];
const noteflowId = existingNoteflow?.id ?? uid("product:noteflow");
await q(
  `INSERT INTO products (id, founder_id, name, url, category, sdk_key, repo_path, subscription, analyze_every, last_release, is_sample, created_at)
   VALUES ($1, $2, 'Noteflow', 'http://127.0.0.1:3100', 'productivity', 'pk_noteflow_demo', 'demo/noteflow', 'continuous', 5, 'v1.4.0', true, now() - interval '12 days')
   ON CONFLICT (id) DO UPDATE SET founder_id = EXCLUDED.founder_id, name = EXCLUDED.name, url = EXCLUDED.url, category = EXCLUDED.category,
     repo_path = EXCLUDED.repo_path, subscription = EXCLUDED.subscription, is_sample = true`,
  [noteflowId, maya],
);
const liftlogId = uid("product:liftlog");
await q(
  `INSERT INTO products (id, founder_id, name, url, category, sdk_key, subscription, is_sample, created_at)
   VALUES ($1, $2, 'Liftlog', 'https://liftlog.example', 'fitness', 'pk_liftlog_sample', 'free', true, now() - interval '9 days')
   ON CONFLICT (id) DO UPDATE SET founder_id = EXCLUDED.founder_id, is_sample = true`,
  [liftlogId, jonas],
);
const quietId = uid("product:quietcal");
await q(
  `INSERT INTO products (id, founder_id, name, url, category, sdk_key, subscription, is_sample, created_at)
   VALUES ($1, $2, 'Quietcal', 'https://quietcal.example', 'productivity', 'pk_quietcal_sample', 'free', true, now() - interval '5 days')
   ON CONFLICT (id) DO UPDATE SET founder_id = EXCLUDED.founder_id, is_sample = true`,
  [quietId, lea],
);

// ---------- tests + steps ----------
async function upsertTest(key, f) {
  const id = uid(`test:${key}`);
  await q(
    `INSERT INTO tests (id, founder_id, product_id, title, product_url, summary, tester_profile, learning_goals, research, target_filters, platform,
       join_options, spots, budget_cap_credits, feedback_pool, first_finder_bonus, reward_type, perk_description, perk_value_eur,
       verification_level, est_minutes, days, category, cover, status, is_sample, created_at, published_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,'live',true, now() - ($25 || ' days')::interval, now() - ($25 || ' days')::interval)
     ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, summary = EXCLUDED.summary, tester_profile = EXCLUDED.tester_profile,
       learning_goals = EXCLUDED.learning_goals, target_filters = EXCLUDED.target_filters, join_options = EXCLUDED.join_options,
       spots = EXCLUDED.spots, budget_cap_credits = EXCLUDED.budget_cap_credits, feedback_pool = EXCLUDED.feedback_pool,
       first_finder_bonus = EXCLUDED.first_finder_bonus, reward_type = EXCLUDED.reward_type, perk_description = EXCLUDED.perk_description,
       perk_value_eur = EXCLUDED.perk_value_eur, verification_level = EXCLUDED.verification_level, est_minutes = EXCLUDED.est_minutes,
       days = EXCLUDED.days, category = EXCLUDED.category, cover = EXCLUDED.cover, is_sample = true`,
    [id, f.founder, f.product, f.title, f.url, f.summary, f.profile, JSON.stringify(f.goals), JSON.stringify(f.research ?? {}),
      JSON.stringify(f.filters ?? { general: true }), f.platform ?? "web", JSON.stringify(f.join ?? [{ kind: "web" }]), f.spots,
      f.budget, f.pool, f.ff, f.reward ?? "cash", f.perk ?? "", f.perkEur ?? 0, f.verification ?? "sdk", f.minutes, f.days ?? 1,
      f.category, JSON.stringify(f.cover ?? {}), String(f.age ?? 6)],
  );
  const steps = [];
  for (const [i, s] of f.steps.entries()) {
    const sid = uid(`step:${key}:${i}`);
    await q(`DELETE FROM steps WHERE test_id = $1 AND ord = $2 AND id <> $3`, [id, i + 1, sid]);
    await q(
      `INSERT INTO steps (id, test_id, ord, label, description, credits, verification, sdk_event, day_offset)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (id) DO UPDATE SET ord = EXCLUDED.ord, label = EXCLUDED.label, description = EXCLUDED.description, credits = EXCLUDED.credits,
         verification = EXCLUDED.verification, sdk_event = EXCLUDED.sdk_event, day_offset = EXCLUDED.day_offset`,
      [sid, id, i + 1, s.label, s.desc ?? "", s.credits, s.verification ?? f.verification ?? "sdk", s.event ?? null, s.day ?? 0],
    );
    steps.push({ id: sid, ord: i + 1, ...s });
  }
  return { id, steps, pool: f.pool, ff: f.ff, title: f.title };
}

const T = {};
T.noteflow = await upsertTest("noteflow-2", {
  founder: maya, product: noteflowId, title: "Noteflow · Test #2", url: "http://127.0.0.1:3100",
  summary: "Noteflow turns lecture notes and PDFs into flashcards and reminds you to review them. We want to know if students get from import to a first review session, and whether sharing a deck is easy.",
  profile: "University students who take notes on a laptop or phone and study with flashcards; a mix of first-time and experienced flashcard users.",
  goals: ["Can students import their own notes without help?", "Do they make 10 flashcards in the first session?", "Do they come back on day 2?", "Would they pay €6/month?"],
  research: { competitors: ["Anki", "Quizlet", "RemNote"], note: "Sample research notes." },
  filters: { devices: ["desktop", "iphone", "android"], languages: ["en", "de"], countries: [], skills: [], general: false },
  join: [{ kind: "web", url: "http://127.0.0.1:3100" }], spots: 20, budget: 1320, pool: 20, ff: 6, minutes: 25, days: 2,
  category: "productivity", cover: { hue: "cobalt", emoji: "📚" }, verification: "sdk", age: 6,
  steps: [
    { label: "Sign up and finish onboarding", event: "signed_up", credits: 5 },
    { label: "Import a lecture note (PDF or text)", event: "imported_note", credits: 5 },
    { label: "Make 10 flashcards", event: "made_flashcards", credits: 10 },
    { label: "Come back the next day and review", event: "reviewed_day2", credits: 15, day: 1 },
    { label: "Short voice interview", event: "interview_done", credits: 5 },
  ],
});
T.liftlog = await upsertTest("liftlog-1", {
  founder: jonas, product: liftlogId, title: "Liftlog · log your first workout", url: "https://liftlog.example",
  summary: "Liftlog is a minimal workout tracker for the gym. Log a workout, set a goal and see your progress chart.",
  profile: "People who go to the gym at least twice a week and use their phone there.",
  goals: ["Is logging a set fast enough between sets?", "Do people understand the progress chart?"],
  filters: { devices: ["iphone", "android"], languages: ["en", "de"], general: false }, platform: "ios",
  join: [{ kind: "testflight", url: "https://testflight.apple.com/join/sample" }, { kind: "web", url: "https://liftlog.example" }],
  spots: 15, budget: 900, pool: 18, ff: 6, minutes: 20, days: 1, category: "fitness", cover: { hue: "amber", emoji: "🏋️" },
  verification: "recording", reward: "choice", perk: "3 months of Liftlog Pro", perkEur: 12, age: 4,
  steps: [
    { label: "Create an account", credits: 5, verification: "recording" },
    { label: "Log a workout with 3 exercises", credits: 12, verification: "recording" },
    { label: "Set a weekly goal", credits: 6, verification: "recording" },
    { label: "Open the progress chart and explain it aloud", credits: 8, verification: "recording" },
  ],
});
T.quiet = await upsertTest("quietcal-1", {
  founder: lea, product: quietId, title: "Quietcal · plan a focus week", url: "https://quietcal.example",
  summary: "Quietcal blocks focus time in your calendar automatically. Connect a calendar, set focus hours and review the suggested week.",
  profile: "Knowledge workers and students who use Google Calendar daily.",
  goals: ["Is connecting a calendar trustworthy?", "Do suggested focus blocks make sense?"],
  spots: 10, budget: 600, pool: 20, ff: 5, minutes: 15, days: 1, category: "productivity", cover: { hue: "green", emoji: "🗓️" },
  verification: "recording", reward: "cash", age: 2,
  steps: [
    { label: "Sign up", credits: 4, verification: "recording" },
    { label: "Connect a calendar (a test calendar is fine)", credits: 8, verification: "recording" },
    { label: "Set your focus hours", credits: 6, verification: "recording" },
    { label: "Review the suggested week", credits: 8, verification: "recording" },
  ],
});

await q("INSERT INTO experiments (id, product_id, key, variants, goal_step, status) VALUES ($1,$2,'share_button','{A,B}','shared_note','running') ON CONFLICT (product_id, key) DO UPDATE SET goal_step = EXCLUDED.goal_step", [uid("exp:share"), noteflowId]);

// ---------- sessions (replace sample sessions only) ----------
await q("DELETE FROM sessions WHERE is_sample = true");
await q("DELETE FROM issues WHERE is_sample = true");
await q("DELETE FROM payouts WHERE is_sample = true");

const NF = T.noteflow;
// reached = number of steps verified; status; country; variant; transcript; struggles; feedback
const NF_SESSIONS = [
  { who: "aylin", reached: 5, status: "done", variant: "A", daysAgo: 5, paid: true,
    transcript: [[3, "Okay, signing up with my uni email."], [62, "Importing my stats lecture, it's a scanned PDF."], [95, "Still spinning… it's been a minute."], [151, "No error at all. I'll paste the text instead."], [190, "Pasting works. Making cards now."], [410, "Where do I share this deck with my study group? Not next to the title…"], [452, "Found it in the three-dot menu."]],
    struggles: [[95, "Import spinner never stops (scanned PDF, 14 pages)", 4], [410, "Looks for Share next to the deck title", 3]],
    fb: { text: "Scanned PDFs over 10 pages spin forever with no error (my 14-page stats lecture). Pasting the text works. Show an error after a few seconds and offer 'Paste text instead' in the same dialog.", r: [2.5, 2.25, 2.5, 2.25], ff: true, issues: ["pdf"] } },
  { who: "ben", reached: 5, status: "done", variant: "A", daysAgo: 5, paid: true,
    transcript: [[5, "Signing up."], [80, "Import worked, it's a text file."], [300, "I want to share this with a friend… where is Share?"], [342, "Oh, it's hidden in the menu. Should be next to the title."]],
    struggles: [[300, "Searches three menus for Share", 3]],
    fb: { text: "Share is hidden in the ⋯ menu on the deck page. I checked the header and the card editor first. Put a Share button next to the deck title.", r: [2.25, 1.75, 2.5, 2.5], ff: true, issues: ["share"] } },
  { who: "emma", reached: 5, status: "done", variant: "B", daysAgo: 4, paid: false,
    transcript: [[4, "Hi, I'm on my iPhone."], [120, "Flashcard answers are really long, I have to scroll on mobile."], [260, "Share is right there next to the title, nice."]],
    struggles: [[120, "Scrolls inside long flashcard answers on iPhone", 2]],
    fb: { text: "On iPhone, generated flashcard answers are too long; I had to scroll inside the card on 4 of 10 cards. Limit answers to 2 lines or offer a 'shorter' button.", r: [2, 1.5, 2.5, 2], ff: true, issues: ["long"] } },
  { who: "ines", reached: 5, status: "done", variant: "B", daysAgo: 3, paid: false,
    transcript: [[6, "Signing up."], [70, "Scanned PDF… it just spins. Same as before I guess."], [140, "Using paste."], [600, "Next day: I forgot about it, there was no reminder."]],
    struggles: [[70, "Import spinner never stops", 4]],
    fb: { text: "Scanned PDF import never finishes and there's no error. Also no reminder on day 2; I only came back because of the test.", r: [1.75, 1.25, 1.25, 1], issues: ["pdf", "remind"] } },
  { who: "greta", reached: 4, status: "feedback", variant: "A", daysAgo: 2,
    transcript: [[10, "Signing up."], [400, "Sharing — hmm, where?"]], struggles: [[400, "Looks for Share in header", 3]] },
  { who: "chloe", reached: 3, status: "live", variant: "B", daysAgo: 1,
    transcript: [[8, "Je commence. Okay, English is fine."], [200, "Cards look good."]], struggles: [] },
  { who: "jan", reached: 3, status: "live", variant: "A", daysAgo: 1, transcript: [[5, "Starting."]], struggles: [] },
  { who: "diego", reached: 2, status: "live", variant: "B", daysAgo: 1,
    transcript: [[30, "Import is spinning for ages…"]], struggles: [[30, "Import spinner never stops", 4]] },
  { who: "farid", reached: 1, status: "abandoned", variant: "A", daysAgo: 3,
    transcript: [[40, "Uploading a scanned PDF."], [160, "Still loading. I'll stop here."]], struggles: [[40, "Import spinner never stops; gives up", 4]] },
  { who: "hugo", reached: 0, status: "joined", variant: "B", daysAgo: 0, transcript: [], struggles: [] },
];

function rubricScore(r) { return Math.round(r.reduce((a, b) => a + b, 0) * 10) / 10; }
const reasonsFor = (r) => ({
  specific: r[0] >= 2 ? "Names the exact screen and element." : "Mentions the area but not the exact element.",
  reproducible: r[1] >= 2 ? "Gives the file type, size and steps to repeat it." : "Hard to repeat from the description alone.",
  new: r[2] >= 2.5 ? "First report of this issue in this test." : "Already reported by another tester.",
  actionable: r[3] >= 2 ? "Suggests a concrete change." : "No suggested change.",
});

const sessionIds = {};
const tsEvents = [];
const countryOf = Object.fromEntries(TESTERS.map((t) => [t.key, t.country]));
for (const s of NF_SESSIONS) {
  const id = uid(`session:noteflow:${s.who}`);
  sessionIds[s.who] = id;
  // Students test after class: 17:00–23:00 Berlin (16–22 UTC), never in the future.
  const start = Math.min(now - HOUR, Math.floor((now - s.daysAgo * DAY) / DAY) * DAY + (16 + Math.floor(rnd() * 6)) * HOUR + Math.floor(rnd() * 50) * 60_000);
  const finished = s.status === "done" ? start + DAY + 3 * HOUR : null;
  const analysis = {
    summary: s.struggles.length ? `Struggled ${s.struggles.length}× — ${s.struggles[0][1].toLowerCase()}.` : "No struggle moments detected.",
    steps: NF.steps.slice(0, s.reached).map((st, i) => ({ ord: st.ord, t: 20 + i * 90, verified: true })),
    struggles: s.struggles.map(([t, label, sev]) => ({ t, label, severity: sev })),
  };
  await q(
    `INSERT INTO sessions (id, test_id, tester_id, status, consent, join_option, transcript, analysis, analysis_status, variant, country,
       is_sample, started_at, live_at, finished_at)
     VALUES ($1,$2,$3,$4,$5,'web',$6,$7,$8,$9,$10,true,$11,$12,$13)`,
    [id, NF.id, tester[s.who], s.status, JSON.stringify({ recording: true, rewards: true, time: true, at: new Date(start).toISOString() }),
      JSON.stringify(s.transcript.map(([t, text]) => ({ t, text }))), JSON.stringify(analysis), s.reached ? "done" : "none",
      JSON.stringify({ share_button: s.variant }), countryOf[s.who], new Date(start), s.status === "joined" ? null : new Date(start + 60_000),
      finished ? new Date(finished) : null],
  );
  for (const st of NF.steps.slice(0, s.reached)) {
    const at = start + (st.day ? DAY + 2 * HOUR : (st.ord * 3) * 60_000);
    await q(
      `INSERT INTO step_completions (session_id, step_id, status, verified_by, evidence, credits, claimed_at, verified_at)
       VALUES ($1,$2,'verified',$3,$4,$5,$6,$6)`,
      [id, st.id, st.ord === 5 ? "gemini_video" : "sdk", JSON.stringify({ t: 20 + (st.ord - 1) * 90 }), st.credits, new Date(at)],
    );
    tsEvents.push({ ts: at, test_id: NF.id, session_id: id, who: s.who, type: "step", name: st.event, props: { ord: st.ord, label: st.label } });
  }
  // page views across the session for the time-of-day heatmap
  for (let k = 0; k < 3 + s.reached * 2; k++) {
    tsEvents.push({ ts: start + k * 70_000, test_id: NF.id, session_id: id, who: s.who, type: "page", name: pick(["/", "/#/import", "/#/notes", "/#/review", "/#/note/n42", "/#/tell-us"]), props: {} });
  }
  tsEvents.push({ ts: start, test_id: NF.id, session_id: id, who: s.who, type: "exposure", name: "share_button", props: { experiment: "share_button", variant: s.variant, product_id: noteflowId } });
  if (s.variant === "B" ? s.reached >= 3 : s.who === "aylin") {
    tsEvents.push({ ts: start + 400_000, test_id: NF.id, session_id: id, who: s.who, type: "conversion", name: "share_button", props: { experiment: "share_button", variant: s.variant, goal: "shared_note", product_id: noteflowId } });
  }
  if (s.struggles.some(([, l]) => /spinner/i.test(l))) {
    tsEvents.push({ ts: start + 150_000, test_id: NF.id, session_id: id, who: s.who, type: "error", name: "import_error", props: { pages: 14, kind: "ocr_timeout" } });
  }
}

// feedback + issues
const ISSUES = {
  pdf: { title: "Scanned PDF import spins forever", detail: "Scanned PDFs over ~10 pages hit the OCR timeout, the error is swallowed and the spinner never stops.", severity: 4, fix: "Show the timeout as an error after 10 s, offer 'Paste text instead', and import long scans page by page." },
  share: { title: "Share button hard to find (hidden in ⋯ menu)", detail: "Testers look for Share next to the deck title and in the header before finding it in the ⋯ menu.", severity: 3, fix: "Move Share next to the deck title (variant B) and keep the menu entry." },
  remind: { title: "No reminder to come back on day 2", detail: "Nothing brings testers back for the spaced-repetition review on day 2.", severity: 2, fix: "Send an email or push reminder at the tester's usual study time." },
  long: { title: "Flashcard answers too long on mobile", detail: "Generated answers overflow the card on small screens.", severity: 2, fix: "Cap answers at two lines and add a 'shorter' action." },
};
// Quote only feedback that talks about this issue (a tester's text can cover several issues).
const ISSUE_WORDS = { pdf: /pdf|scan/i, share: /share/i, remind: /remind|day 2|come back/i, long: /long|answer/i };
function quotesFor(k, reporters) {
  const withText = reporters.filter((s) => s.fb);
  const relevant = withText.filter((s) => ISSUE_WORDS[k].test(s.fb.text));
  return relevant.map((s) => ({ session_id: sessionIds[s.who], text: s.fb.text }));
}
const issueIds = {};
for (const [k, v] of Object.entries(ISSUES)) {
  const reporters = NF_SESSIONS.filter((s) => s.fb?.issues?.includes(k) || s.struggles.some(([, l]) => (k === "pdf" && /spinner/i.test(l)) || (k === "share" && /share/i.test(l)) || (k === "long" && /long/i.test(l))));
  const first = reporters.find((s) => s.fb?.ff && s.fb.issues.includes(k));
  const id = uid(`issue:${k}`);
  issueIds[k] = id;
  await q(
    `INSERT INTO issues (id, test_id, title, detail, severity, count, quotes, moments, first_finder_session_id, public_known, suggested_fix, is_sample, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,false,$10,true, now() - interval '5 days')`,
    [id, NF.id, v.title, v.detail, v.severity, Math.max(1, reporters.length),
      JSON.stringify(quotesFor(k, reporters)),
      JSON.stringify(reporters.flatMap((s) => s.struggles.filter(([, l]) => (k === "pdf" ? /spinner/i : k === "share" ? /share/i : /long/i).test(l)).map(([t, label]) => ({ session_id: sessionIds[s.who], t, label })))),
      first ? sessionIds[first.who] : null, v.fix],
  );
}
for (const s of NF_SESSIONS.filter((x) => x.fb)) {
  const score = rubricScore(s.fb.r);
  const credits = Math.round((score / 10) * NF.pool);
  await q(
    `INSERT INTO feedback (session_id, text, voice_transcript, rubric, reasons, score, credits, first_finder, first_finder_credits, issue_ids, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, now() - ($11 || ' days')::interval)`,
    [sessionIds[s.who], s.fb.text,
      JSON.stringify([{ role: "ai", text: "What was the hardest moment?" }, { role: "tester", text: s.fb.text }]),
      JSON.stringify({ specific: s.fb.r[0], reproducible: s.fb.r[1], new: s.fb.r[2], actionable: s.fb.r[3] }),
      JSON.stringify(reasonsFor(s.fb.r)), score, credits, !!s.fb.ff, s.fb.ff ? NF.ff : 0,
      s.fb.issues.map((k) => issueIds[k]), String(s.daysAgo)],
  );
}

// Liftlog + Quietcal: a few sample sessions so testers' rewards and the feed have history
const OTHER = [
  { test: T.liftlog, who: "sam", reached: 4, status: "done", paid: true, fb: [2, 1.5, 2.5, 2], text: "Logging a set needs 4 taps; between sets that's too slow. A '+1 set' button on the exercise row would fix it.", daysAgo: 3 },
  { test: T.liftlog, who: "emma", reached: 4, status: "done", paid: false, fb: [1.5, 1, 1.5, 1.5], text: "The progress chart's y-axis has no unit, I wasn't sure if it's kg or reps.", daysAgo: 2 },
  { test: T.liftlog, who: "jan", reached: 2, status: "live", daysAgo: 0 },
  { test: T.quiet, who: "sam", reached: 2, status: "live", daysAgo: 0 },
  { test: T.quiet, who: "aylin", reached: 4, status: "done", paid: false, fb: [2, 2, 2.5, 2], text: "Connecting Google Calendar asks for full write access with no explanation; I almost stopped. Explain why before the Google screen.", daysAgo: 1 },
];
for (const s of OTHER) {
  const id = uid(`session:${s.test.id}:${s.who}`);
  const start = now - s.daysAgo * DAY - 3 * HOUR;
  await q(
    `INSERT INTO sessions (id, test_id, tester_id, status, consent, join_option, analysis_status, country, is_sample, started_at, live_at, finished_at)
     VALUES ($1,$2,$3,$4,$5,'web',$6,$7,true,$8,$8,$9)`,
    [id, s.test.id, tester[s.who], s.status, JSON.stringify({ recording: true, rewards: true, time: true }), s.reached ? "done" : "none",
      countryOf[s.who], new Date(start), s.status === "done" ? new Date(start + 40 * 60_000) : null],
  );
  for (const st of s.test.steps.slice(0, s.reached)) {
    await q(`INSERT INTO step_completions (session_id, step_id, status, verified_by, credits, claimed_at, verified_at) VALUES ($1,$2,'verified','gemini_video',$3,$4,$4)`,
      [id, st.id, st.credits, new Date(start + st.ord * 5 * 60_000)]);
    tsEvents.push({ ts: start + st.ord * 5 * 60_000, test_id: s.test.id, session_id: id, who: s.who, type: "step", name: `step_${st.ord}`, props: { ord: st.ord, label: st.label } });
  }
  if (s.fb) {
    const score = rubricScore(s.fb);
    await q(`INSERT INTO feedback (session_id, text, rubric, reasons, score, credits, first_finder, first_finder_credits) VALUES ($1,$2,$3,$4,$5,$6,true,$7)`,
      [id, s.text, JSON.stringify({ specific: s.fb[0], reproducible: s.fb[1], new: s.fb[2], actionable: s.fb[3] }), JSON.stringify(reasonsFor(s.fb)),
        score, Math.round((score / 10) * s.test.pool), s.test.ff]);
  }
  s.id = id;
}

// payouts = verified steps + feedback + first finder (same rule as lib/session-core.ts settleSession)
const allSample = [...NF_SESSIONS.map((s) => ({ ...s, id: sessionIds[s.who], testId: NF.id })), ...OTHER.map((s) => ({ ...s, testId: s.test.id }))];
for (const s of allSample) {
  if (!s.reached) continue;
  const [tot] = await q(
    `SELECT COALESCE((SELECT sum(credits) FROM step_completions WHERE session_id = $1 AND status = 'verified'),0)::int
          + COALESCE((SELECT credits + first_finder_credits FROM feedback WHERE session_id = $1),0)::int AS total`,
    [s.id],
  );
  const reward = (await q("SELECT reward_type FROM tests WHERE id = $1", [s.testId]))[0].reward_type;
  await q(
    `INSERT INTO payouts (test_id, tester_id, credits, method, status, marked_paid_at, is_sample) VALUES ($1,$2,$3,$4,$5,$6,true)`,
    [s.testId, tester[s.who], tot.total, reward === "perk" ? "perk" : "cash", s.paid ? "paid" : "owed", s.paid ? new Date(now - DAY) : null],
  );
}

// ---------- HImprove pipeline ----------
await q("DELETE FROM improve_issues WHERE is_sample = true");
await q("DELETE FROM analyses WHERE product_id = $1 AND (result->>'is_sample')::boolean IS TRUE", [noteflowId]);

// Real unified diffs against demo/noteflow when its files exist (generated the same way as the live "Draft fix").
function lineDiff(a, b) {
  const A = a.split("\n"), B = b.split("\n"), n = A.length, m = B.length;
  const L = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const ops = []; let i = 0, j = 0;
  while (i < n && j < m) { if (A[i] === B[j]) { ops.push([" ", A[i]]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) ops.push(["-", A[i++]]); else ops.push(["+", B[j++]]); }
  while (i < n) ops.push(["-", A[i++]]); while (j < m) ops.push(["+", B[j++]]);
  return ops;
}
function unified(file, before, after, ctx = 3) {
  const ops = lineDiff(before, after);
  const out = [`--- a/${file}`, `+++ b/${file}`];
  let k = 0, aLine = 1, bLine = 1;
  while (k < ops.length) {
    if (ops[k][0] === " ") { k++; aLine++; bLine++; continue; }
    let s = k; let back = 0; while (s > 0 && ops[s - 1][0] === " " && back < ctx) { s--; back++; }
    let e = k, quiet = 0;
    while (e < ops.length && quiet <= ctx * 2) { quiet = ops[e][0] === " " ? quiet + 1 : 0; e++; }
    e = Math.min(ops.length, e - Math.max(0, quiet - ctx));
    const hunk = ops.slice(s, e);
    const aStart = aLine - back, bStart = bLine - back;
    const aLen = hunk.filter((o) => o[0] !== "+").length, bLen = hunk.filter((o) => o[0] !== "-").length;
    out.push(`@@ -${aStart},${aLen} +${bStart},${bLen} @@`, ...hunk.map(([t, l]) => `${t}${l}`));
    for (let x = k; x < e; x++) { if (ops[x][0] !== "+") aLine++; if (ops[x][0] !== "-") bLine++; }
    k = e;
  }
  return out.length > 2 ? out.join("\n") : "";
}
function draftFromRepo(rel, edits) {
  const p = join(ROOT, "demo/noteflow", rel);
  if (!existsSync(p)) return null;
  const before = readFileSync(p, "utf8");
  let after = before;
  for (const edit of edits) {
    if (typeof edit === "function") { after = edit(after); continue; }
    const [find, replace] = edit;
    if (!after.includes(find)) return null;
    after = after.replace(find, replace);
  }
  return after === before ? null : unified(rel, before, after);
}
// Targeted edits against the real demo code (same edit → diff path as the live "Draft fix").
const pdfDiff = (() => {
  const d = draftFromRepo("public/app.js", [[
    `  } catch (err) {
    // TODO: show a friendly error message here.
    console.debug("PDF import failed", err);
  }`,
    `  } catch (err) {
    // Scanned PDFs can hit the OCR timeout: say so instead of spinning forever.
    const timedOut = err?.name === "AbortError";
    alpha.track("import_error", { reason: timedOut ? "ocr_timeout" : "parse_error" });
    status.innerHTML = \`<p style="color:var(--warn)">\${timedOut ? "This scanned PDF is taking too long to read." : esc(err?.message || "This PDF could not be read.")}</p>
      <button class="btn small" id="paste-instead" data-alpha="paste-instead">Paste text instead</button>\`;
    document.getElementById("paste-instead")?.addEventListener("click", () => {
      document.getElementById("pdf-form").hidden = true;
      document.getElementById("paste-form").hidden = false;
      document.getElementById("note-text")?.focus();
    });
  }`,
  ]]);
  return d ? { file: "public/app.js", diff: d } : null;
})();
const shareDiff = (() => {
  const d = draftFromRepo("public/app.js", [
    [`const shareInline = shareVariant === "B" ? \`<button class="btn small" id="share-inline" data-alpha="share-inline">Share</button>\` : "";`,
     `// Variant B won the share_button test: Share always sits next to the title.
    const shareInline = \`<button class="btn small" id="share-inline" data-alpha="share-inline">Share</button>\`;`],
    [`const shareInMenu = shareVariant === "A" ? \`<button id="share-menu" data-alpha="share-menu">Share</button>\` : "";`,
     `const shareInMenu = \`<button id="share-menu" data-alpha="share-menu">Share</button>\`; // keep the menu entry too`],
  ]);
  return d ? { file: "public/app.js", diff: d } : null;
})();

const IMPROVE = [
  { key: "pdf", issue: "pdf", title: "PDF import spins forever on scanned files", kind: "code", severity: 4, stage: "drafted",
    why: "Scanned PDFs over 10 pages hit the OCR timeout, but the error is swallowed, so the spinner never stops. import_error events match the recorded sessions.",
    plan: ["Surface the timeout as a visible error after 10 s", "Offer “Paste text instead” in the same dialog", "Process scanned PDFs page by page in the background"],
    impact: "Est. +20 pts import completion", diff: pdfDiff },
  { key: "share", issue: "share", title: "Share button hidden behind the menu", kind: "ui", severity: 3, stage: "pr_open",
    why: "Testers looked for sharing next to the deck title and in the header before giving up. The share_button A/B test favours B (button next to the title).",
    plan: ["Move Share next to the deck title (variant B)", "Add a copy-link shortcut", "Keep the menu entry for discoverability"], impact: "A/B: B converts better", diff: shareDiff },
  { key: "remind", issue: "remind", title: "No reminder to come back on day 2", kind: "ux", severity: 2, stage: "found",
    why: "Day-2 return drops from 70% (testers, who were told) to 41% for real users; testers say nothing reminded them.", plan: ["Ask for a reminder time after the first review", "Send an email at that time on day 2"], impact: "Day-2 return" },
  { key: "pricing", title: "Pricing page not linked from the app", kind: "ux", severity: 1, stage: "found",
    why: "Two testers asked what Noteflow costs during the interview and could not find it.", plan: ["Link pricing from the account menu"], impact: "Pricing clarity" },
  { key: "long", issue: "long", title: "Flashcard answers too long on mobile", kind: "ui", severity: 2, stage: "retesting",
    why: "Generated answers overflow the card on small screens.", plan: ["Cap answers at two lines", "Add a 'shorter' action"], impact: "Mobile review flow" },
  { key: "email", title: "Sign-up email arrives late", kind: "code", severity: 2, stage: "verified",
    why: "Confirmation emails took up to 4 minutes; re-test showed sign-up completion +12 pts after moving to a transactional provider.", plan: ["Send confirmation through the transactional queue"], impact: "Completion +12 pts" },
];
for (const [i, it] of IMPROVE.entries()) {
  const ev = [];
  if (it.issue) {
    const [iss] = await q("SELECT quotes, moments, count FROM issues WHERE id = $1", [issueIds[it.issue]]);
    for (const qt of (iss.quotes ?? []).slice(0, 2)) ev.push({ kind: "quote", text: qt.text, session_id: qt.session_id });
    for (const mo of (iss.moments ?? []).slice(0, 3)) ev.push({ kind: "moment", text: mo.label, session_id: mo.session_id, t: mo.t });
    ev.push({ kind: "funnel", text: `${iss.count} of ${NF_SESSIONS.length} testers affected` });
  }
  if (it.key === "pdf") ev.push({ kind: "funnel", text: "import_error events recorded by the SDK in the last 7 days" });
  if (it.key === "share") ev.push({ kind: "ab", text: "share_button: variant B (next to title) converts better than A (menu)" });
  await q(
    `INSERT INTO improve_issues (id, product_id, issue_id, title, kind, severity, stage, evidence, fix_plan, diff, files, why, impact, is_sample, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,true, now() - ($14 || ' hours')::interval, now() - ($14 || ' hours')::interval)`,
    [uid(`improve:${it.key}`), noteflowId, it.issue ? issueIds[it.issue] : null, it.title, it.kind, it.severity, it.stage, JSON.stringify(ev),
      it.plan.map((p, n) => `${n + 1}. ${p}`).join("\n"), it.diff?.diff ?? "", it.diff ? [it.diff.file] : [], it.why, it.impact, String(100 - i * 12)],
  );
}
await q(
  `INSERT INTO analyses (product_id, test_id, trigger, status, result, sessions_seen, created_at)
   VALUES ($1,$2,'sessions','done',$3,4, now() - interval '20 hours')`,
  [noteflowId, NF.id, JSON.stringify({ kind: "improve", is_sample: true, summary: "Import of scanned PDFs blocks 40% of testers; Share is hard to find in variant A; day-2 return is low for real users.", findings: IMPROVE.length })],
);

// ---------- ClickHouse ----------
await ch.command({ query: "DELETE FROM events WHERE is_sample = 1", clickhouse_settings: { mutations_sync: "2" } });
await ch.command({ query: "DELETE FROM match_scores WHERE is_sample = 1", clickhouse_settings: { mutations_sync: "2" } });

const UA = "Mozilla/5.0 (sample)";
const rows = tsEvents.map((e) => ({
  ts: chTs(e.ts), test_id: e.test_id, session_id: e.session_id, tester_id_hash: hmacHash(tester[e.who]), source: e.type === "page" || e.type === "step" || e.type === "error" || e.type === "exposure" || e.type === "conversion" ? "sdk" : "session",
  type: e.type, name: e.name, props: JSON.stringify(e.props ?? {}), user_agent: UA, bot_score: 0.02, audience: "tester", country: countryOf[e.who] ?? "", is_sample: 1,
}));

// Real users of Noteflow via the SDK (audience 'real'): same shape as /api/ingest (latest test id + props.product_id).
const REAL_COUNTRIES = ["DE", "DE", "DE", "DE", "AT", "CH", "NL", "FR", "GB", "PL", "ES", "US", "SE", "IT"];
const funnel = [["signed_up", 1], ["imported_note", 0.66], ["made_flashcards", 0.58], ["reviewed_day2", 0.41]];
for (let u = 0; u < 260; u++) {
  const userHash = hmacHash(`real-${u}`);
  const sess = `real-${u}`;
  const country = pick(REAL_COUNTRIES);
  const start = randomTs(7, 0);
  const variant = u % 2 ? "B" : "A";
  const base = { test_id: NF.id, session_id: sess, tester_id_hash: userHash, source: "sdk", user_agent: UA, audience: "real", country, is_sample: 1, bot_score: 0.03 };
  const r = rnd();
  let t = start;
  for (const [name, p] of funnel) {
    if (r > p) break;
    t += (name === "reviewed_day2" ? DAY : 4 * 60_000) + Math.floor(rnd() * 120_000);
    if (t > now) break;
    rows.push({ ...base, ts: chTs(t), type: "step", name, props: JSON.stringify({ product_id: noteflowId }) });
  }
  for (let k = 0; k < 4; k++) rows.push({ ...base, ts: chTs(start + k * 50_000), type: "page", name: pick(["/", "/#/import", "/#/notes", "/#/review", "/#/note/n42"]), props: JSON.stringify({ product_id: noteflowId }) });
  rows.push({ ...base, ts: chTs(start + 30_000), type: "exposure", name: "share_button", props: JSON.stringify({ experiment: "share_button", variant, product_id: noteflowId }) });
  if (rnd() < (variant === "B" ? 0.21 : 0.12)) rows.push({ ...base, ts: chTs(start + 300_000), type: "conversion", name: "share_button", props: JSON.stringify({ experiment: "share_button", variant, goal: "shared_note", product_id: noteflowId }) });
  if (r > 0.66 && r < 0.95 && rnd() < 0.45) rows.push({ ...base, ts: chTs(start + 200_000), type: "error", name: "import_error", props: JSON.stringify({ product_id: noteflowId, kind: "ocr_timeout" }) });
}
// Recent traffic in the last 24 h for the event-health card, plus a few bots (filtered everywhere)
for (let k = 0; k < 140; k++) {
  const ts = now - Math.floor(rnd() * 23 * HOUR);
  const bot = k % 11 === 0;
  rows.push({ ts: chTs(ts), test_id: NF.id, session_id: `recent-${k % 37}`, tester_id_hash: hmacHash(`recent-${k % 37}`), source: "sdk",
    type: bot ? "page" : pick(["page", "page", "click", "step", "step"]), name: bot ? "/" : pick(["made_flashcards", "imported_note", "/#/notes", "/#/review"]),
    props: JSON.stringify({ product_id: noteflowId }), user_agent: bot ? "HeadlessChrome (sample)" : UA, bot_score: bot ? 0.97 : 0.04, audience: "real", country: pick(REAL_COUNTRIES), is_sample: 1 });
}
rows.push({ ts: chTs(now - 30 * HOUR), test_id: NF.id, session_id: "", tester_id_hash: "", source: "sdk", type: "release", name: "v1.4.0", props: JSON.stringify({ product_id: noteflowId, version: "v1.4.0" }), user_agent: UA, bot_score: 0, audience: "real", country: "", is_sample: 1 });
// sign-ups by channel for the sample people
for (const t of TESTERS) rows.push({ ts: chTs(now - 12 * DAY + Math.floor(rnd() * 10 * DAY)), test_id: "", session_id: "", tester_id_hash: hmacHash(tester[t.key]), source: "app", type: "signup", name: "tester", props: JSON.stringify({ channel: t.ch }), user_agent: UA, bot_score: 0, audience: "tester", country: t.country, is_sample: 1 });

await ch.insert({ table: "events", format: "JSONEachRow", values: rows });

const ms = [];
for (const test of [T.noteflow, T.liftlog, T.quiet]) {
  for (const t of TESTERS) {
    const similarity = 0.4 + rnd() * 0.5, insight = t.insight / 10, reliability = Math.min(1, t.finished / 8), fresh = rnd() < 0.5 ? 1 : 0, diversity = rnd() * 0.6;
    const score = Math.round((0.4 * similarity + 0.25 * insight + 0.2 * reliability + 0.1 * fresh + 0.05 * diversity) * 100) / 100;
    ms.push({
      ts: chTs(now - Math.floor(rnd() * 5 * DAY)), test_id: test.id, tester_id_hash: hmacHash(tester[t.key]), score, similarity, insight, reliability, fresh_eyes: fresh, diversity,
      reasons: JSON.stringify([
        similarity > 0.7 ? `Interested in ${t.interests[0]}` : `Skills: ${t.skills.join(", ")}`,
        insight > 0.7 ? `Average insight ${t.insight}` : `Reliable: ${t.finished} tests finished`,
        fresh ? "Fresh eyes: new to this category" : `Speaks ${t.languages.join("/")}`,
      ]),
      is_sample: 1,
    });
  }
}
await ch.insert({ table: "match_scores", format: "JSONEachRow", values: ms });

console.log(`seeded: 3 sample founders, ${TESTERS.length} sample testers, 3 tests, ${allSample.length} sessions, ${Object.keys(ISSUES).length} issues, ${IMPROVE.length} improve issues${pdfDiff ? ` (diffs on ${pdfDiff.file})` : " (demo repo not found or changed: diffs empty)"}, ${rows.length} events, ${ms.length} match scores`);
console.log("sample logins (dev magic link): maya@sample.alpha-demo.dev (founder), sam@sample.alpha-demo.dev (tester)");
await db.end();
await ch.close();
