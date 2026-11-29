// FAKE DATA for demoing the matching engine: 20 sample testers + 2 sample founders. Sample founders only ever match sample testers
// (and real founders never see them), so this is never mixed with real data. Run: pnpm --filter web seed:engine  (--clear removes it).
import pg from "pg";

const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
const D = "@sample.alpha-demo.dev";
if (process.argv.includes("--clear")) {
  const r = await c.query("DELETE FROM users WHERE is_sample AND (email LIKE $1 OR email LIKE $2)", [`engine-tester-%${D}`, `engine-founder-%${D}`]);
  await c.query("DELETE FROM test_briefs WHERE is_sample AND founder_id NOT IN (SELECT id FROM users)");
  console.log(`removed ${r.rowCount} sample engine users (their briefs, matches and tests cascade)`);
  await c.end();
  process.exit(0);
}

// [name, role, company, seniority, domains, skills, tools, pain point, formats, timezone, hours, sampleScore]
const T = [
  ["Lena Fischer", "Freelance product designer", "Self-employed", "Senior", ["fintech", "design"], ["design", "invoicing"], ["Figma", "Wise", "Notion"], "Sending invoices to clients abroad takes days and the fees are unclear.", ["usability", "interview"], "Europe/Berlin", 6, 5],
  ["Omar Haddad", "Backend engineer", "Sample Cloud", "Mid-level", ["devtools"], ["backend", "APIs"], ["GitHub", "Linear", "Slack"], "Reviewing pull requests across time zones stalls releases.", ["usability", "sdk"], "Europe/London", 4, 4],
  ["Priya Nair", "Nurse practitioner", "Sample Clinic", "Senior", ["health"], ["clinical"], ["Epic", "Slack"], "Charting after shifts eats my evenings.", ["interview"], "Europe/Berlin", 3, 4],
  ["Jonas Weber", "Student", "", "Student", ["edtech"], ["research"], ["Notion", "Zoom"], "Group projects fall apart because nobody sees who owns what.", ["usability"], "Europe/Berlin", 8, 3],
  ["Mia Rossi", "Accountant", "Sample Books", "Mid-level", ["fintech"], ["accounting"], ["Excel", "QuickBooks"], "Reconciling payments from three countries in a spreadsheet.", ["usability", "interview"], "Europe/Rome", 5, 5],
  ["Kenji Sato", "Freelance developer", "Self-employed", "Senior", ["fintech", "devtools"], ["frontend"], ["Wise", "GitHub", "Stripe"], "Clients abroad pay late and I chase them by email.", ["usability", "interview", "sdk"], "Asia/Tokyo", 5, 4],
  ["Amara Okafor", "Operations manager", "Sample Logistics", "Lead or manager", ["logistics"], ["operations"], ["Excel", "Slack", "Jira"], "Status updates live in five different tools.", ["usability"], "Africa/Lagos", 3, 3],
  ["Tomás Silva", "Freelance translator", "Self-employed", "Mid-level", ["media"], ["translation"], ["Wise", "Revolut"], "Getting paid from agencies in different currencies.", ["usability", "interview"], "Europe/Lisbon", 6, 4],
  ["Hannah Berg", "HR manager", "Sample Staffing", "Lead or manager", ["hr"], ["recruiting"], ["Greenhouse", "Slack"], "Candidates drop out between interview rounds.", ["interview"], "Europe/Berlin", 2, 4],
  ["Diego Alvarez", "Freelance video editor", "Self-employed", "Mid-level", ["media", "fintech"], ["editing"], ["Wise", "Notion"], "I invoice clients in USD and lose money on conversion every time.", ["usability"], "America/Mexico_City", 7, 5],
  ["Sofia Marino", "Product manager", "Sample Pay GmbH", "Senior", ["fintech"], ["product"], ["Jira", "Slack", "Stripe"], "Onboarding drop-off in payment flows is hard to diagnose.", ["usability", "interview"], "Europe/Berlin", 3, 5],
  ["Ethan Brooks", "Data analyst", "Sample Retail", "Mid-level", ["ecommerce"], ["SQL"], ["Excel", "Airtable"], "Weekly reports are rebuilt by hand every Monday.", ["usability"], "America/New_York", 4, 3],
  ["Nadia Karim", "Freelance copywriter", "Self-employed", "Senior", ["media", "fintech"], ["writing"], ["Revolut", "Notion"], "International clients pay in different ways and nobody explains the fees.", ["usability", "interview"], "Europe/Berlin", 6, 4],
  ["Lukas Meyer", "Security engineer", "Sample Secure", "Senior", ["security", "devtools"], ["security"], ["GitHub", "Slack"], "Secrets leak into repos despite policies.", ["sdk", "usability"], "Europe/Berlin", 2, 4],
  ["Chloe Martin", "Teacher", "Sample School", "Mid-level", ["edtech"], ["teaching"], ["Google Workspace", "Zoom"], "Grading takes my whole weekend.", ["usability"], "Europe/Paris", 3, 3],
  ["Raj Patel", "Founder", "Sample Wise Labs", "Founder", ["fintech"], ["payments"], ["Wise", "Stripe"], "Cross-border payouts to contractors.", ["interview", "usability"], "Asia/Kolkata", 2, 4],
  ["Elena Petrova", "Freelance illustrator", "Self-employed", "Junior", ["media"], ["illustration"], ["Figma", "Wise"], "Clients ask for invoices in formats I don't know.", ["usability"], "Europe/Berlin", 5, 2],
  ["Marcus Lee", "Support lead", "Sample SaaS", "Lead or manager", ["devtools"], ["support"], ["Zendesk", "Slack"], "Ticket handoffs lose context.", ["interview", "usability"], "Asia/Singapore", 3, 4],
  ["Zoe Adams", "Freelance consultant", "Self-employed", "Senior", ["fintech", "hr"], ["consulting"], ["Wise", "QuickBooks", "Notion"], "Chasing international invoices and tracking which are paid.", ["usability", "interview"], "Europe/London", 4, 5],
  ["Ivan Horvat", "Mechanical engineer", "Sample Works", "Mid-level", ["manufacturing"], ["CAD"], ["Excel"], "Version control for drawings is a mess.", ["usability"], "Europe/Zagreb", 2, 3],
];
const emails = [];
for (const [i, t] of T.entries()) {
  const email = `engine-tester-${String(i + 1).padStart(2, "0")}${D}`;
  emails.push(email);
  const u = (await c.query(`INSERT INTO users (email, name, role, channel, is_sample) VALUES ($1,$2,'tester','seed',true) ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name RETURNING id`, [email, `${t[0]} (sample)`])).rows[0];
  await c.query(
    `INSERT INTO tester_onboarding (user_id, status, step, source, role, company, seniority, skills, domains, tools, pain_points, categories, hours_per_week, formats, timezone, is_sample)
     VALUES ($1,'active','done','seed',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,true)
     ON CONFLICT (user_id) DO UPDATE SET status='active', paused=false, role=EXCLUDED.role, company=EXCLUDED.company, domains=EXCLUDED.domains, tools=EXCLUDED.tools, pain_points=EXCLUDED.pain_points,
       formats=EXCLUDED.formats, timezone=EXCLUDED.timezone, hours_per_week=EXCLUDED.hours_per_week, embedding=NULL`,
    [u.id, t[1], t[2], t[3], t[5], t[4], t[6], [t[7]], t[4].map((d) => d[0].toUpperCase() + d.slice(1)), t[10], t[8], t[9]]);
  for (const k of ["recording", "confidentiality", "data_sharing", "rewards"]) await c.query("INSERT INTO tester_consents (user_id, type) VALUES ($1,$2) ON CONFLICT DO NOTHING", [u.id, k]);
  await c.query(`INSERT INTO tester_sample_tasks (user_id, response, score, score_reason) VALUES ($1,'Sample response (fake data).',$2,'Sample score (fake data).') ON CONFLICT (user_id) DO UPDATE SET score = EXCLUDED.score`, [u.id, t[11]]);
  await c.query(`INSERT INTO tester_profiles (user_id, hours_per_week, onboarded_at) VALUES ($1,$2,now()) ON CONFLICT (user_id) DO NOTHING`, [u.id, t[10]]);
}
for (const n of [1, 2]) {
  await c.query(`INSERT INTO users (email, name, role, channel, is_sample) VALUES ($1,$2,'founder','seed',true) ON CONFLICT (email) DO NOTHING`, [`engine-founder-${n}${D}`, `Sample Founder ${n}`]);
}
console.log(`seeded ${T.length} FAKE testers and 2 FAKE founders (${D}). Sign in as engine-founder-1${D} (dev magic link) to demo the engine. Remove with: pnpm --filter web seed:engine:clear`);
await c.end();
