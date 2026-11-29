import { requirePageUser } from "@/lib/auth";
import { FounderShell } from "@/components/founder-shell";
import { Empty, SampleBadge } from "@/components/ui";
import { q } from "@/lib/db";
import { PlanPicker } from "./plan-picker";

export const metadata = { title: "Billing" };

export default async function BillingPage() {
  const user = await requirePageUser("founder", "/f/billing");
  const products = await q<{ id: string; name: string; url: string; subscription: "free" | "continuous"; analyze_every: number; is_sample: boolean; tests: number; analyses: number }>(
    `SELECT p.id, p.name, p.url, p.subscription, p.analyze_every, p.is_sample,
            (SELECT count(*)::int FROM tests t WHERE t.product_id = p.id) AS tests,
            (SELECT count(*)::int FROM analyses a WHERE a.product_id = p.id AND a.status = 'done') AS analyses
     FROM products p WHERE p.founder_id = $1 ORDER BY p.created_at`,
    [user.id],
  );
  return (
    <FounderShell user={user} title="Billing">
      <div className="grid gap-3.5 md:grid-cols-2">
        <div className="rounded-[18px] bg-white p-5 shadow-card">
          <div className="text-[12px] font-bold uppercase tracking-wide text-mute">Free</div>
          <div className="num mt-1 text-[28px] font-extrabold">€0</div>
          <ul className="mb-0 mt-2 pl-4 text-[13.5px] text-ink-2">
            <li>Your first test free, up to 10 testers</li>
            <li>One AI analysis per test</li>
            <li>Recordings, transcripts, insight scores, payouts ledger</li>
            <li>Then €2 per finished tester</li>
          </ul>
        </div>
        <div className="rounded-[18px] bg-ink p-5 text-white shadow-card">
          <div className="text-[12px] font-bold uppercase tracking-wide text-white/60">Continuous improvement</div>
          <div className="num mt-1 text-[28px] font-extrabold">€49<span className="text-[15px] font-semibold text-white/60"> / month per product</span></div>
          <ul className="mb-0 mt-2 pl-4 text-[13.5px] text-white/80">
            <li>AI analysis after every N new sessions, nightly and after each deploy</li>
            <li>UI, UX and code suggestions with evidence and a diff (read-only repo)</li>
            <li>A/B tests through the SDK, real users vs testers</li>
            <li>Fix → re-test pipeline; Alpha never pushes or merges</li>
          </ul>
        </div>
      </div>
      <p className="m-0 text-[12.5px] text-mute">Sample prices. No card is collected here: at launch, billing runs through a licensed payment partner. Rewards to testers are always paid by you directly; Alpha never holds money.</p>
      <h2 className="m-0 mt-2 text-[15px] font-bold">Your products</h2>
      {products.length === 0 ? <Empty title="No products yet">Publish a test to add your product.</Empty> : (
        <div className="flex flex-col gap-3">
          {products.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-4 rounded-[18px] bg-white p-4 shadow-card">
              <div className="min-w-0 flex-[1_1_240px]">
                <div className="font-bold">{p.name}{p.is_sample && <SampleBadge className="ml-2" />}</div>
                <div className="truncate text-[12.5px] text-mute">{p.url} · {p.tests} {p.tests === 1 ? "test" : "tests"} · {p.analyses} AI {p.analyses === 1 ? "analysis" : "analyses"}</div>
              </div>
              <PlanPicker productId={p.id} subscription={p.subscription} analyzeEvery={p.analyze_every} />
            </div>
          ))}
        </div>
      )}
    </FounderShell>
  );
}
