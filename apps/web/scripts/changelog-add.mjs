// Log "what users told us → what we changed" for the public stats page.
// Usage: pnpm --filter web changelog:add "what they said" "what we changed" [tester|founder]
import pg from "pg";
const [said, changed, who = "tester"] = process.argv.slice(2);
if (!said || !changed || !["tester", "founder"].includes(who)) {
  console.error('Usage: changelog:add "what they said" "what we changed" [tester|founder]');
  process.exit(1);
}
const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
await c.query("INSERT INTO changelog (said, changed, who) VALUES ($1, $2, $3)", [said.slice(0, 500), changed.slice(0, 500), who]);
await c.end();
console.log("logged");
