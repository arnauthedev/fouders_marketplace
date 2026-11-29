import Link from "next/link";
import { requirePageUser } from "@/lib/auth";
import { FounderShell } from "@/components/founder-shell";
import { Empty, Panel, SampleBadge, timeAgo } from "@/components/ui";
import { eventHealth, experiments, founderProducts, funnelCompare, lastImproveAnalysis, pipeline, productTestIds, STAGES, type ImproveIssue } from "@/lib/improve-data";
import { abResults, type AbResults } from "@/lib/ab";
import { maybeNightly } from "@/lib/improve-trigger";
import { isAnalysisRunning } from "@/lib/ai/improve";
import { resolveRepo } from "@/lib/repo";
import { diffStat } from "@/lib/diff";
import { env } from "@/lib/env";
import { isUuid } from "@/lib/http";
import { DraftActions, RunAnalysis } from "./improve-actions";

export const metadata = { title: "Improve" };
export const dynamic = "force-dynamic";

const SEV = { 4: "Blocker", 3: "Major", 2: "Minor", 1: "Cosmetic" } as Record<number, string>;
const META_TONE: Record<string, string> = { found: "text-mute", drafted: "text-rose-ink", pr_open: "text-cobalt", retesting: "text-amber-ink", verified: "text-green-ink" };

export default async function ImprovePage({ searchParams }: { searchParams: Promise<{ product?: string; issue?: string }> }) {
  const user = await requirePageUser("founder", "/f/improve");
  const sp = await searchParams;
  const products = await founderProducts(user.id);
  if (!products.length) {
    return (
      <FounderShell user={user} title="Improve">
        <Empty title="No product yet">Create your first test and Alpha registers your product. <Link className="link" href="/f/tests/new">New test</Link></Empty>
      </FounderShell>
    );
  }
  const product = products.find((p) => p.id === sp.product) ?? products[0];
  const testIds = await productTestIds(product.id);
  maybeNightly(product.id).catch(() => {});

  const [health, funnel, exps, issues, last] = await Promise.all([
    eventHealth(product.id, testIds).catch(() => null),
    funnelCompare(product.id, testIds).catch(() => ({ rows: [], realBase: 0, testerBase: 0 })),
    experiments(product.id),
    pipeline(product.id),
    lastImproveAnalysis(product.id),
  ]);
  const ab: AbResults[] = (await Promise.all(exps.map((e) => abResults(product.id, e.key).catch(() => null)))).filter((x): x is AbResults => !!x);
  const repo = resolveRepo(product.repo_path);
  const selected: ImproveIssue | undefined =
    (sp.issue && isUuid(sp.issue) ? issues.find((i) => i.id === sp.issue) : undefined) ??
    issues.find((i) => i.stage === "drafted") ?? issues.find((i) => i.stage !== "verified") ?? issues[0];
  const href = (issueId?: string) => `/f/improve?product=${product.id}${issueId ? `&issue=${issueId}` : ""}`;
  const anySample = product.is_sample;

  return (
    <FounderShell
      user={user}
      title="Improve"
      actions={
        <span className="inline-flex h-[30px] items-center gap-1.5 rounded-full bg-page px-3 font-mono text-[12px] text-ink-2">
          {repo ? `${product.repo_path} · read-only` : "no code connected"}
        </span>
      }
    >
      <div className="-mt-1 flex flex-wrap items-center gap-2 text-[13.5px] text-mute">
        <span className="flex-1">From problem to verified fix: SDK analytics, AI fix drafts, re-tests.</span>
        {products.length > 1 && (
          <nav aria-label="Product" className="flex flex-wrap gap-1 rounded-[12px] border border-line bg-subtle p-1">
            {products.map((p) => (
              <Link key={p.id} href={`/f/improve?product=${p.id}`} className={`rounded-[9px] px-3 py-1.5 text-[12.5px] font-semibold no-underline ${p.id === product.id ? "bg-white text-ink shadow-card" : "text-ink-2"}`}>
                {p.name}
              </Link>
            ))}
          </nav>
        )}
        {anySample && <SampleBadge />}
      </div>

      {/* Continuous analysis */}
      <section aria-label="Continuous analysis" className="flex flex-wrap items-center gap-3 rounded-[16px] bg-cobalt-tint px-4 py-3">
        <div className="min-w-0 flex-[1_1_380px]">
          <div className="text-[12px] font-bold uppercase tracking-[0.06em] text-cobalt">
            {product.subscription === "continuous" ? `Continuous analysis · every ${product.analyze_every} sessions, nightly and on each release` : "Free plan · one AI analysis per test"}
          </div>
          <div className="mt-0.5 text-[13.5px] text-ink">
            {last ? (
              <>
                <span className="font-semibold">Last run {timeAgo(last.created_at)}</span> ({last.trigger}){last.result?.summary ? `: ${last.result.summary}` : ""}
                {last.result?.is_sample && <SampleBadge className="ml-2" />}
              </>
            ) : (
              "No analysis yet. Run one once a few testers have finished."
            )}
          </div>
        </div>
        <RunAnalysis productId={product.id} running={isAnalysisRunning(product.id)} />
        {product.subscription !== "continuous" && <Link href="/f/billing" className="link text-[13px] font-semibold">Get continuous analysis · €49/month</Link>}
      </section>

      <div className="flex flex-wrap gap-4">
        {/* SDK event health */}
        <section aria-label="SDK" className="flex min-w-0 flex-[1_1_280px] flex-col gap-2.5 rounded-[16px] p-[16px_18px] shadow-card">
          <div className="flex items-center justify-between">
            <h2 className="m-0 text-[15px] font-extrabold">SDK events</h2>
            {health?.connected ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-green-tint px-2.5 py-1 text-[12px] font-bold text-green-ink"><span className="h-2 w-2 rounded-full bg-green" />Connected</span>
            ) : (
              <Link href="/docs" className="rounded-full bg-page px-2.5 py-1 text-[12px] font-bold text-ink-2 no-underline">Not connected · install</Link>
            )}
          </div>
          {health?.connected ? (
            <>
              <div className="flex items-end gap-5">
                <div><div className="num text-[30px] font-extrabold leading-tight tracking-tight">{health.last24h.toLocaleString("en")}</div><div className="text-[12.5px] text-mute">events in the last 24 h</div></div>
                <div><div className="num text-[18px] font-bold">{health.lastHour.toLocaleString("en")}</div><div className="text-[12.5px] text-mute">last hour</div></div>
              </div>
              <div className="flex flex-col gap-1.5">
                {health.topNames.map((n) => (
                  <div key={n.name} className="flex items-center justify-between rounded-[10px] bg-subtle px-2.5 py-1.5">
                    <code className={`font-mono text-[12px] ${/error/.test(n.name) ? "text-rose-ink" : "text-ink-2"}`}>{n.name}</code>
                    <span className="num text-[12.5px] font-semibold">{n.n.toLocaleString("en")}</span>
                  </div>
                ))}
              </div>
              <div className="text-[12.5px] text-mute">
                {Math.round(health.botShare * 100)}% of traffic filtered as bots and excluded from every chart.
                {health.lastEvent && <> Last event {timeAgo(health.lastEvent.replace(" ", "T") + "Z")}.</>}
                {(health.lastRelease || product.last_release) && <> Release <code className="font-mono">{health.lastRelease || product.last_release}</code>.</>}
              </div>
            </>
          ) : (
            <p className="m-0 text-[13px] text-mute">Add the snippet from <Link className="link" href="/docs">SDK &amp; events</Link> to see your real users next to Alpha testers and verify steps automatically.</p>
          )}
        </section>

        {/* Real users vs testers */}
        <section aria-label="Real users vs testers" className="min-w-0 flex-[2_1_420px] rounded-[16px] p-[16px_18px] shadow-card">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="m-0 text-[15px] font-extrabold">Your real users vs Alpha testers</h2>
            <div className="flex gap-3 text-[12px] text-mute">
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-[#A9B9F7]" />Real users (SDK, 7 days{funnel.realBase ? ` · ${funnel.realBase}` : ""})</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-cobalt" />Alpha testers{funnel.testerBase ? ` · ${funnel.testerBase}` : ""}</span>
            </div>
          </div>
          {funnel.rows.length ? (
            <div className="flex flex-col gap-2.5">
              {funnel.rows.map((r) => (
                <div key={r.step} className="grid grid-cols-[minmax(0,130px)_minmax(0,1fr)_84px] items-center gap-3 text-[12.5px]">
                  <span className="truncate text-ink-2" title={r.label}>{r.label}</span>
                  <div className="flex flex-col gap-[3px]">
                    <div className="h-2 rounded bg-[#A9B9F7]" style={{ width: `${r.real}%` }} />
                    <div className="h-2 rounded bg-cobalt" style={{ width: `${r.tester}%` }} />
                  </div>
                  <span className="num text-right">{funnel.realBase ? `${r.real}%` : "–"} · {funnel.testerBase ? `${r.tester}%` : "–"}</span>
                </div>
              ))}
              <p className="m-0 mt-1 text-[12.5px] text-mute">{representativeNote(funnel.rows, funnel.realBase, funnel.testerBase)}</p>
            </div>
          ) : (
            <p className="m-0 text-[13px] text-mute">Steps with an SDK event name appear here once events arrive.</p>
          )}
        </section>
      </div>

      {/* A/B tests */}
      {ab.length > 0 && (
        <section aria-label="A/B tests" className="rounded-[16px] p-[16px_18px] shadow-card">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="m-0 text-[15px] font-extrabold">A/B tests</h2>
            <span className="text-[12.5px] text-mute">Bayesian · winner at 95%</span>
          </div>
          <div className="flex flex-col gap-4">
            {ab.map((x) => (
              <div key={x.key} className="grid gap-3 md:grid-cols-2">
                {(["real", "testers"] as const).map((aud) => {
                  const r = x[aud];
                  const v = r.verdict;
                  return (
                    <div key={aud} className="rounded-[14px] bg-subtle p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <code className="font-mono text-[12.5px] font-semibold">{x.key}</code>
                        <span className="text-[12px] text-mute">{aud === "real" ? "Real users" : "Alpha testers"}{x.goal ? ` · goal ${x.goal}` : ""}</span>
                      </div>
                      <div className="mt-2 flex flex-col gap-1.5">
                        {r.variants.map((s) => (
                          <div key={s.variant} className="grid grid-cols-[22px_minmax(0,1fr)_120px] items-center gap-2 text-[12.5px]">
                            <span className="font-bold">{s.variant}</span>
                            <div className="h-2 overflow-hidden rounded bg-white"><div className="h-full rounded bg-cobalt" style={{ width: `${Math.round(s.rate * 100)}%` }} /></div>
                            <span className="num text-right text-ink-2">{s.converted}/{s.exposed} · {Math.round(s.rate * 100)}%</span>
                          </div>
                        ))}
                      </div>
                      {v.status === "no_data" ? (
                        <div className="mt-2 text-[12.5px] text-mute">No exposures yet.</div>
                      ) : (
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[12.5px]">
                          <span className={`rounded-full px-2.5 py-0.5 font-bold ${v.status === "keep_running" ? "bg-cobalt-tint text-cobalt" : "bg-green-tint text-green-ink"}`}>
                            {Math.round(v.probBetter * 100)}% likely {v.challenger} is better
                          </span>
                          <span className="num text-ink-2">expected lift {v.expectedLift >= 0 ? "+" : ""}{Math.round(v.expectedLift * 100)}%</span>
                          <span className="w-full text-mute">{v.recommendation}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Pipeline */}
      <section aria-label="Fix pipeline" className="rounded-[16px] p-[16px_18px] shadow-card">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 className="m-0 text-[15px] font-extrabold">Fix pipeline</h2>
          <span className="text-[12.5px] text-mute">Select an issue to see the AI fix draft</span>
        </div>
        {issues.length ? (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-2.5">
            {STAGES.map((col) => {
              const cards = issues.filter((i) => i.stage === col.key);
              return (
                <div key={col.key} className="flex flex-col gap-2 rounded-[14px] bg-subtle p-2.5">
                  <div className="flex justify-between px-1 py-0.5 text-[12px] font-bold text-ink-2"><span>{col.label}</span><span className="num text-mute">{cards.length}</span></div>
                  {cards.map((k) => (
                    <Link
                      key={k.id}
                      href={href(k.id)}
                      scroll={false}
                      className={`flex flex-col gap-1.5 rounded-[11px] bg-white p-2.5 text-[12.5px] font-medium text-ink no-underline ${selected?.id === k.id ? "border-2 border-ink" : "border border-line"}`}
                    >
                      <span className="num text-[11px] text-mute">ALP-{k.ref} · {k.kind.toUpperCase()}{k.is_sample ? " · sample" : ""}</span>
                      <span className="font-bold leading-snug">{k.title}</span>
                      <span className={`text-[11.5px] font-semibold ${META_TONE[k.stage]}`}>{cardMeta(k)}</span>
                    </Link>
                  ))}
                </div>
              );
            })}
          </div>
        ) : (
          <Empty title="Nothing in the pipeline yet">Run an analysis after the first sessions; findings land in “Found”.</Empty>
        )}
      </section>

      {/* Fix draft */}
      {selected && (
        <section aria-label="Fix draft" id="code" className="flex flex-wrap gap-[18px] rounded-[16px] p-[18px] shadow-card">
          <div className="flex min-w-0 flex-[2_1_320px] flex-col gap-3">
            <div>
              <div className={`text-[12px] font-bold ${selected.severity >= 3 ? "text-rose-ink" : "text-mute"}`}>
                ALP-{selected.ref} · {SEV[selected.severity] ?? "Minor"}{selected.issue_count ? ` · ${selected.issue_count} tester${selected.issue_count === 1 ? "" : "s"}` : ""}
              </div>
              <h2 className="m-0 mt-1 text-[19px] font-extrabold leading-tight">{selected.title}</h2>
            </div>
            {selected.why && <p className="m-0 text-[13.5px] leading-relaxed text-ink-2">{selected.why}</p>}
            {selected.fix_plan && (
              <div>
                <div className="text-[12px] font-bold uppercase tracking-[0.06em] text-cobalt">AI fix plan</div>
                <ol className="m-0 mt-1.5 flex list-decimal flex-col gap-1 pl-5 text-[13.5px]">
                  {selected.fix_plan.split("\n").filter(Boolean).map((p, i) => <li key={i}>{p.replace(/^\d+\.\s*/, "")}</li>)}
                </ol>
              </div>
            )}
            <div className="flex flex-wrap gap-1.5 text-[12px] font-semibold">
              {selected.impact && <span className="rounded-full bg-green-tint px-2.5 py-1 text-green-ink">{selected.impact}</span>}
              <span className="rounded-full bg-page px-2.5 py-1 text-ink-2">{evidenceSummary(selected)}</span>
            </div>
            {selected.evidence.length > 0 && (
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                {selected.evidence.slice(0, 6).map((e, i) => (
                  <li key={i} className="flex gap-2 rounded-[10px] bg-subtle px-2.5 py-2 text-[12.5px]">
                    <span className={`shrink-0 font-bold ${e.kind === "moment" ? "text-rose-ink" : e.kind === "quote" ? "text-ink-2" : "text-cobalt"}`}>{e.kind}</span>
                    <span className="min-w-0 flex-1">
                      {e.kind === "quote" ? `“${e.text}”` : e.text}
                      {e.session_id && (
                        <Link className="link ml-1.5 whitespace-nowrap font-semibold" href={`/f/sessions/${e.session_id}${typeof e.t === "number" ? `?t=${Math.round(e.t)}` : ""}`}>
                          {typeof e.t === "number" ? `watch ${Math.floor(e.t / 60)}:${String(Math.round(e.t) % 60).padStart(2, "0")}` : "open session"}
                        </Link>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <DraftActions
              issueId={selected.id}
              stage={selected.stage}
              hasDiff={!!selected.diff}
              hasRepo={!!repo}
              githubConnected={!!env.githubToken}
              diff={selected.diff}
            />
            <div className="text-[12px] text-mute">Drafts only. Alpha never pushes or merges; nothing changes without you.</div>
          </div>
          <DiffPanel issue={selected} hasRepo={!!repo} />
        </section>
      )}
    </FounderShell>
  );
}

function DiffPanel({ issue, hasRepo }: { issue: ImproveIssue; hasRepo: boolean }) {
  const st = issue.diff ? diffStat(issue.diff) : null;
  const lines = issue.diff ? issue.diff.split("\n").slice(0, 400) : [];
  return (
    <div className="min-w-0 flex-[3_1_420px] self-start overflow-hidden rounded-[14px] bg-ink">
      <div className="flex justify-between gap-3 border-b border-[#27272A] px-3.5 py-2.5 font-mono text-[12px] text-faint">
        <span className="truncate">{issue.files.length ? issue.files.join(", ") : hasRepo ? "No diff yet" : "No code connected"}</span>
        {st && <span className="shrink-0"><span className="text-[#A6F4C5]">+{st.add}</span> <span className="text-[#FECDCA]">−{st.del}</span></span>}
      </div>
      {lines.length ? (
        <pre className="m-0 max-h-[520px] overflow-auto py-2 font-mono text-[12px] leading-[1.65]" style={{ fontVariantLigatures: "none" }}>
          <div className="inline-block min-w-full">
          {lines.map((l, i) => {
            const meta = l.startsWith("@@") || l.startsWith("---") || l.startsWith("+++");
            const add = !meta && l.startsWith("+"), del = !meta && l.startsWith("-");
            return (
              <div key={i} className="whitespace-pre px-3.5" style={{ background: add ? "rgba(18,183,106,0.14)" : del ? "rgba(229,72,77,0.16)" : "transparent", color: meta ? "#8EA6FF" : add ? "#A6F4C5" : del ? "#FECDCA" : "#E7EAF6" }}>
                {l || " "}
              </div>
            );
          })}
          </div>
        </pre>
      ) : (
        <div className="px-4 py-10 text-center text-[13px] text-faint">
          {hasRepo ? "Press “Draft fix”: Gemini reads the relevant files (read-only) and proposes a diff here." : "Connect your code (read-only) to get a diff. Without it, suggestions stay high level."}
        </div>
      )}
    </div>
  );
}

function cardMeta(k: ImproveIssue): string {
  const sev = SEV[k.severity] ?? "Minor";
  if (k.stage === "drafted") return `${sev} · draft ready`;
  if (k.stage === "pr_open") return k.pr_url ? "Draft PR open" : `${sev} · PR open`;
  if (k.stage === "retesting") return "Re-testing with fresh testers";
  if (k.stage === "verified") return k.impact || "Fix verified";
  return k.issue_count ? `${sev} · ${k.issue_count} tester${k.issue_count === 1 ? "" : "s"}` : sev;
}
function evidenceSummary(k: ImproveIssue): string {
  const moments = k.evidence.filter((e) => e.kind === "moment").length;
  const quotes = k.evidence.filter((e) => e.kind === "quote").length;
  const parts = [moments && `${moments} clip${moments > 1 ? "s" : ""}`, quotes && `${quotes} quote${quotes > 1 ? "s" : ""}`, k.evidence.some((e) => e.kind === "ab") && "A/B", k.evidence.some((e) => e.kind === "funnel") && "funnel"].filter(Boolean);
  return parts.length ? parts.join(" · ") : "No evidence attached";
}
function representativeNote(rows: { label: string; real: number; tester: number }[], realBase: number, testerBase: number): string {
  if (!realBase) return "No real-user events yet. Install the SDK to compare.";
  if (!testerBase) return "No tester sessions yet.";
  let worst = rows[0], gap = -1;
  for (let i = 1; i < rows.length; i++) {
    const dropReal = rows[i - 1].real - rows[i].real, dropTest = rows[i - 1].tester - rows[i].tester;
    if (dropReal + dropTest > gap) { gap = dropReal + dropTest; worst = rows[i]; }
  }
  const i = rows.indexOf(worst);
  const dr = rows[i - 1] ? rows[i - 1].real - worst.real : 0, dt = rows[i - 1] ? rows[i - 1].tester - worst.tester : 0;
  const close = Math.abs(dr - dt) <= 12;
  return `Biggest drop: “${worst.label}” (real −${dr} pts, testers −${dt} pts). ${close ? "Testers drop where your real users do, so their feedback there is representative." : "Testers behave differently here, so weigh their feedback with care."}`;
}
