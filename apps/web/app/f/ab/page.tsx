import Link from "next/link";
import { requirePageUser } from "@/lib/auth";
import { FounderShell } from "@/components/founder-shell";
import { Empty, SampleBadge } from "@/components/ui";
import { founderProducts } from "@/lib/improve-data";
import { abResults, type AbResults } from "@/lib/ab";
import { detectExperiments } from "@/lib/sdk-detect";
import { one } from "@/lib/db";
import { AutoRefresh } from "../_founder/widgets";
import { VariantBars, ProbabilityMeter } from "../_founder/viz";

export const metadata = { title: "A/B tests" };
export const dynamic = "force-dynamic";

const STATUS: Record<string, { label: string; cls: string }> = {
  winner: { label: "Winner found", cls: "bg-green-tint text-green-ink" },
  loser: { label: "Control wins", cls: "bg-green-tint text-green-ink" },
  keep_running: { label: "Keep running", cls: "bg-cobalt-tint text-cobalt" },
  no_data: { label: "No data yet", cls: "bg-page text-mute" },
};

export default async function AbPage({ searchParams }: { searchParams: Promise<{ product?: string }> }) {
  const user = await requirePageUser("founder", "/f/ab");
  const sp = await searchParams;
  const products = await founderProducts(user.id);
  const product = products.find((p) => p.id === sp.product) ?? products[0];
  if (!product) {
    return <FounderShell user={user} title="A/B tests"><Empty title="No product yet">Start a stage test and connect the SDK; A/B tests appear here on their own. <Link className="link" href="/f/tests/new">New stage test</Link></Empty></FounderShell>;
  }
  const [detected, key] = await Promise.all([detectExperiments(product.id), one<{ sdk_key: string }>("SELECT sdk_key FROM products WHERE id = $1", [product.id])]);
  const results = new Map<string, AbResults>();
  await Promise.all(detected.map(async (e) => { const r = await abResults(product.id, e.key).catch(() => null); if (r) results.set(e.key, r); }));

  return (
    <FounderShell user={user} title="A/B tests" actions={products.length > 1 ? (
      <nav aria-label="Product" className="flex gap-1">{products.map((p) => <Link key={p.id} href={`/f/ab?product=${p.id}`} className={`rounded-lg px-2.5 py-1.5 text-[12.5px] font-semibold no-underline ${p.id === product.id ? "bg-ink text-white" : "bg-page text-ink-2"}`}>{p.name}</Link>)}</nav>
    ) : null}>
      <AutoRefresh seconds={10} />
      <section className="flex flex-wrap items-center gap-3 rounded-[18px] bg-subtle p-4">
        <div className="min-w-0 flex-[1_1_380px] text-[13.5px] text-ink-2">
          <b className="text-ink">One line in your code creates an A/B test.</b> Alpha splits users 50/50 (sticky per person), counts who reaches the goal stage, and tells you when a winner is clear (Bayesian, 95%). Alpha testers and your real users are measured separately.
        </div>
        <pre className="m-0 overflow-x-auto rounded-[12px] bg-ink px-3 py-2 font-mono text-[12px] text-white"><code>{`const v = await alpha.variant('share_button', ['A', 'B'], { goal: 'shared_note' })`}</code></pre>
      </section>

      {detected.length === 0 ? (
        <Empty title="No A/B tests yet">
          Add <code className="font-mono">alpha.variant()</code> anywhere in {product.name}. It shows up here the first time a user hits it. SDK key: <code className="font-mono">{key?.sdk_key}</code> · <Link className="link" href="/docs">SDK docs</Link>
        </Empty>
      ) : detected.map((e) => {
        const r = results.get(e.key);
        return (
          <section key={e.key} id={e.key} aria-label={e.key} className="scroll-mt-4 rounded-[18px] bg-white p-5 shadow-card">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <h2 className="m-0 text-[17px] font-extrabold">{e.key.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())}</h2>
              <span className="rounded-full bg-green-tint px-2.5 py-0.5 text-[11.5px] font-bold text-green-ink">{e.status === "running" ? "Running" : e.status}</span>
              {product.is_sample && <SampleBadge />}
              <span className="flex-1" />
              <span className="text-[12px] text-mute">Detected from your SDK · {new Date(e.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
            </div>
            <code className="mb-4 block overflow-x-auto rounded-[10px] bg-page px-3 py-2 font-mono text-[12px] text-ink-2">alpha.variant(&apos;{e.key}&apos;, [{e.variants.map((v) => `'${v}'`).join(", ")}]{e.goal ? `, { goal: '${e.goal}' }` : ""})</code>
            {r ? (
              <div className="grid gap-4 lg:grid-cols-2">
                {(["real", "testers"] as const).map((aud) => {
                  const a = r[aud];
                  const v = a.verdict;
                  const n = a.variants.reduce((s, x) => s + x.exposed, 0);
                  const early = v.status !== "no_data" && Math.min(...a.variants.map((x) => x.exposed)) < 10; // too few people to call
                  const st = early ? { label: "Collecting data", cls: "bg-page text-ink-2" } : STATUS[v.status];
                  return (
                    <div key={aud} className="rounded-[14px] border border-line p-4">
                      <div className="mb-2 flex items-center gap-2">
                        <h3 className="m-0 flex-1 text-[14px] font-bold">{aud === "real" ? "Your real users" : "Alpha testers"} <span className="num font-normal text-mute">· {n}</span></h3>
                        <span className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-bold ${st.cls}`}>{st.label}</span>
                      </div>
                      <VariantBars rows={a.variants} goal={r.goal} control={v.control} />
                      {early && <p className="mb-0 mt-3 text-[13px] text-mute">Too early to call: at least 10 people per variant are needed before Alpha compares them ({a.variants.map((x) => `${x.variant}: ${x.exposed}`).join(", ")}).</p>}
                      {v.status !== "no_data" && !early && (
                        <div className="mt-3 flex flex-col gap-2">
                          <ProbabilityMeter prob={v.probBetter} challenger={v.challenger} control={v.control} />
                          <p className="m-0 text-[13px] text-ink-2"><b>{Math.round(v.probBetter * 100)}% likely {v.challenger} is better</b> · expected lift {v.expectedLift >= 0 ? "+" : ""}{Math.round(v.expectedLift * 100)}%. {v.recommendation}</p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : <p className="m-0 text-[13px] text-mute">Results are briefly unavailable (analytics). They come back on their own.</p>}
          </section>
        );
      })}
    </FounderShell>
  );
}
