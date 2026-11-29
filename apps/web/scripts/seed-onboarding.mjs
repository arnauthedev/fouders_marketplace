// FAKE DATA for local testing only: 5 sample testers across onboarding states and sources. Run: pnpm --filter web seed:onboarding  (--clear removes them).
import pg from "pg";

const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
const DOMAIN = "@sample.alpha-demo.dev";
if (process.argv.includes("--clear")) {
  const r = await c.query("DELETE FROM users WHERE is_sample AND email LIKE $1", [`onboard-%${DOMAIN}`]);
  console.log(`removed ${r.rowCount} sample onboarding testers`);
  await c.end();
  process.exit(0);
}
const PEOPLE = [
  { n: "Lena Fischer (sample)", role: "Product manager", company: "Sample Pay GmbH", sen: "Senior", src: "linkedin", status: "active", step: "done", dom: ["fintech"], score: 5 },
  { n: "Omar Haddad (sample)", role: "Backend engineer", company: "Sample Cloud", sen: "Mid-level", src: "whatsapp", status: "active", step: "done", dom: ["devtools"], score: 3 },
  { n: "Priya Nair (sample)", role: "Nurse practitioner", company: "Sample Clinic", sen: "Senior", src: "reddit", status: "onboarding", step: "tools", dom: ["health"], score: null },
  { n: "Jonas Weber (sample)", role: "Student", company: "", sen: "Student", src: "friends", status: "onboarding", step: "confirm", dom: [], score: null },
  { n: "Mia Rossi (sample)", role: "", company: "", sen: "", src: "linkedin", status: "waitlisted", step: "profile", dom: [], score: null },
];
for (const [i, p] of PEOPLE.entries()) {
  const email = `onboard-${i + 1}${DOMAIN}`;
  const u = (await c.query(
    `INSERT INTO users (email, name, role, channel, is_sample) VALUES ($1,$2,'tester',$3,true)
     ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name RETURNING id`, [email, p.n, p.src])).rows[0];
  await c.query(
    `INSERT INTO tester_onboarding (user_id, status, step, source, role, company, seniority, skills, domains, tools, pain_points, categories, hours_per_week, formats, timezone, is_sample)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,2,$13,'Europe/Berlin',true)
     ON CONFLICT (user_id) DO UPDATE SET status = EXCLUDED.status, step = EXCLUDED.step, source = EXCLUDED.source`,
    [u.id, p.status, p.step, p.src, p.role, p.company, p.sen, ["research"], p.dom, ["Slack", "Notion"], ["Sample pain point: copying data between tools by hand."], ["Fintech"], ["usability"]]);
  if (p.step === "done") {
    for (const t of ["recording", "confidentiality", "data_sharing", "rewards"]) await c.query("INSERT INTO tester_consents (user_id, type) VALUES ($1,$2) ON CONFLICT DO NOTHING", [u.id, t]);
    await c.query(
      `INSERT INTO tester_sample_tasks (user_id, response, score, score_reason) VALUES ($1,$2,$3,'Sample score (fake data).') ON CONFLICT (user_id) DO NOTHING`,
      [u.id, "Sample response (fake data): the Skip for now link is hard to see and the password rule is unclear.", p.score]);
  }
}
console.log(`seeded ${PEOPLE.length} FAKE sample testers (${DOMAIN}); remove with: pnpm --filter web seed:onboarding:clear`);
await c.end();
