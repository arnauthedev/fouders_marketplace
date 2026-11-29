import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePageUser } from "@/lib/auth";
import { FounderShell } from "@/components/founder-shell";
import { Panel, Kpi, Empty, SampleBadge, fmtDuration } from "@/components/ui";
import { crEur, eur, maxPerTester } from "@/lib/credits";
import { isUuid } from "@/lib/http";
import {
  ownedTest, founderTests, testSteps, testSessions, funnel, funnelEnds, countryStats, heatmap, testKpis, rankedIssues, improveStages,
  latestAnalysis, topStruggle, sessionMedia, type TestRow,
} from "@/lib/founder-queries";
import { funnelStages, deviceLabel } from "@/lib/test-datasets";
import { testerMix } from "@/lib/matching";
import { one } from "@/lib/db";
import { FunnelViz, GeoMap, HeatmapViz, MeterList } from "../../_founder/viz";
import { InlineClip } from "../../_founder/clip";
import { AutoRefresh, RunFindings, RaiseOffer, TestStatus, CopyLink } from "../../_founder/widgets";
import { IssueList, SessionsBrowser, AskChat, type IssueItem } from "./tab-widgets";
import { TestEditor } from "../_editor/test-editor";
import { editorInitial } from "../_editor/load";

export const metadata = { title: "Overview" };

const TABS = [
  ["overview", "Overview"],
  ["ai", "AI analysis"],
  ["sessions", "Sessions"],
  ["ask", "Ask AI"],
  ["settings", "Settings"],
] as const;
type Tab = (typeof TABS)[number][0];

const TAG_STYLE: Record<string, string> = {
  Blocker: "bg-rose-tint text-rose-ink", Bug: "bg-rose-tint text-rose-ink", UX: "bg-page text-ink-2", Testing: "bg-cobalt-tint text-cobalt",
  Pricing: "bg-page text-ink-2", Idea: "bg-cobalt-tint text-cobalt", Praise: "bg-green-tint text-green-ink",
};
const STAGES = [
  ["found", "Open", "bg-rose"], ["drafted", "Fix drafted", "bg-amber"], ["pr_open", "PR open", "bg-cobalt"], ["retesting", "Re-testing", "bg-faint"], ["verified", "Fixed", "bg-green"],
] as const;

function greeting() {
  const h = Number(new Intl.DateTimeFormat("en", { hour: "numeric", hourCycle: "h23", timeZone: "Europe/Berlin" }).format(new Date()));
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export default async function TestPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; s?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  let tab: Tab = (TABS.find(([k]) => k === sp.tab)?.[0] ?? "overview") as Tab;
  if (!isUuid(id)) notFound();
  const user = await requirePageUser("founder", `/f/tests/${id}${tab === "overview" ? "" : `?tab=${tab}`}`);
  const test = await ownedTest(user.id, id);
  if (!test) notFound();
  if (!sp.tab && test.status === "draft") tab = "settings"; // drafts open where you finish them
  const [tests, kpis, counts] = await Promise.all([
    founderTests(user.id), testKpis(id),
    one<{ sessions: number; issues: number }>("SELECT (SELECT count(*)::int FROM sessions WHERE test_id = $1) AS sessions, (SELECT count(*)::int FROM issues WHERE test_id = $1) AS issues", [id]),
  ]);
  const k = kpis!;
  const steps = await testSteps(id);
  const perTester = maxPerTester(steps.map((s) => s.credits), test.feedback_pool, test.first_finder_bonus, test.offer_raise_pct);
  const hoursLive = test.published_at ? (Date.now() - new Date(test.published_at).getTime()) / 3.6e6 : 0;
  const slow = test.status === "live" && hoursLive >= 2 && k.joined < test.spots * Math.min(1, hoursLive / 24) * 0.5;
  const inviteUrl = `/t/tests/${test.id}?ch=founder-invite`;
  const badge = (n?: number) => (n ? <span className="num ml-1.5 rounded-full bg-page px-1.5 py-px text-[11px] font-bold text-mute">{n}</span> : null);

  return (
    <FounderShell user={user} title={`${greeting()}, ${user.name.split(" ")[0] || "there"}!`} actions={<CopyLink url={inviteUrl} />}>
      {tab === "overview" && <AutoRefresh seconds={15} />}
      <div className="flex flex-wrap items-center gap-2.5">
        <nav aria-label="Your tests" className="flex flex-wrap gap-1.5">
          {tests.slice(0, 6).map((t) => (
            <Link key={t.id} href={`/f/tests/${t.id}${tab === "overview" ? "" : `?tab=${tab}`}`} aria-current={t.id === id ? "page" : undefined}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-[13px] font-semibold no-underline ${t.id === id ? "border-ink bg-white text-ink" : "border-line bg-subtle text-ink-2 hover:bg-white"}`}>
              {t.title.toLowerCase().startsWith(t.product_name.toLowerCase()) ? t.title.slice(0, 40) : `${t.product_name} · ${t.title.slice(0, 30)}`}
              {t.status !== "live" && <span className="text-[11px] font-medium text-mute">({t.status})</span>}
            </Link>
          ))}
        </nav>
        {test.is_sample && <SampleBadge />}
        <div className="flex-1" />
        <TestStatus testId={id} status={test.status} />
        <Link href="/f/tests/new" className="inline-flex h-10 items-center rounded-xl bg-ink px-4 text-[13.5px] font-bold text-white no-underline">+ New stage test</Link>
      </div>

      {slow && (
        <section aria-label="Fill rate" className="flex flex-wrap items-center gap-3 rounded-[18px] bg-amber-tint p-4">
          <div className="min-w-0 flex-[1_1_300px]">
            <div className="font-bold text-amber-deep">This test is filling slowly: {k.joined} of {test.spots} in {Math.round(hoursLive)} h</div>
            <div className="text-[13px] text-amber-deep/80">Raise the offer by 25% to {eur(Math.round(perTester * 1.25))} per tester. It applies to everyone, including testers already in progress.</div>
          </div>
          <RaiseOffer testId={id} pct={25} label="Raise for everyone" />
        </section>
      )}

      <nav aria-label="Test sections" className="-mb-1 flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map(([key, label]) => (
          <Link key={key} href={key === "overview" ? `/f/tests/${id}` : `/f/tests/${id}?tab=${key}`} aria-current={tab === key ? "page" : undefined}
            className={`-mb-px inline-flex h-11 shrink-0 items-center border-b-2 px-3.5 text-[14px] font-semibold no-underline ${tab === key ? "border-ink text-ink" : "border-transparent text-mute hover:text-ink"}`}>
            {key === "ask" && <span aria-hidden className="mr-1.5 text-cobalt">✦</span>}
            {label}
            {key === "ai" && badge(counts?.issues)}
            {key === "sessions" && badge(counts?.sessions)}
          </Link>
        ))}
      </nav>

      {tab === "overview" && <OverviewTab test={test} k={k} steps={steps} perTester={perTester} />}
      {tab === "ai" && <AiTab test={test} joined={k.joined} />}
      {tab === "sessions" && <SessionsTab founderId={user.id} testId={id} stepsTotal={steps.length} initial={sp.s} />}
      {tab === "ask" && <AskChat testId={id} />}
      {tab === "settings" && <TestEditor mode="edit" testId={id} status={test.status} sessions={k.joined} initial={await editorInitial(test)} />}
    </FounderShell>
  );
}

type Kpis = NonNullable<Awaited<ReturnType<typeof testKpis>>>;
type Steps = Awaited<ReturnType<typeof testSteps>>;

async function OverviewTab({ test, k, steps, perTester }: { test: TestRow; k: Kpis; steps: Steps; perTester: number }) {
  const [fun, ends, geo, heat, mix] = await Promise.all([funnel(test.id, steps), funnelEnds(test.id), countryStats(test.id), heatmap(test.id), testerMix(test.id).catch(() => null)]);
  const stages = funnelStages(steps, fun.rows, ends);
  const completion = k.joined ? Math.round((k.finished / k.joined) * 100) : 0;
  const spentPct = test.budget_cap_credits ? Math.min(100, Math.round((k.earned / test.budget_cap_credits) * 100)) : 0;
  const items = (m?: Record<string, number>) => Object.entries(m ?? {}).map(([label, n]) => ({ label, n }));
  return (
    <>
      <section aria-label="Key numbers" className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3.5">
        <Kpi label="Spent so far" tone="amber" value={eur(k.earned)}
          sub={<span className="flex flex-col gap-1.5">
            <span className="h-1.5 overflow-hidden rounded-full bg-white" aria-label={`${spentPct}% of the budget cap`}><span className="block h-full rounded-full bg-amber" style={{ width: `${spentPct}%` }} /></span>
            <span className="text-amber-ink">{spentPct}% of {crEur(test.budget_cap_credits)} cap · {eur(k.owed)} owed · {eur(k.paid)} paid</span>
          </span>} />
        <Kpi label="Testers finished" value={`${k.finished}/${test.spots}`} sub={`${k.in_progress} in progress · ${completion}% of joined finished`} />
        <Kpi label="Time in your app" value={k.seconds ? fmtDuration(k.seconds) : "—"} sub={k.joined ? `${Math.round(k.seconds / 60 / Math.max(1, k.joined))} min per tester` : "No sessions yet"} />
        <Kpi label="Avg insight score" tone="cobalt" value={k.avg_insight ?? "—"} sub={`${k.feedback_n} feedback ${k.feedback_n === 1 ? "item" : "items"} · scored on 4 public rules`} />
      </section>

      <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Panel title="Tester funnel" action={<span className="text-[12px] text-mute">{fun.source === "clickhouse" ? "live from ClickHouse" : "verified steps"}</span>}>
          {steps.length ? <FunnelViz stages={stages} /> : <Empty title="No steps" />}
        </Panel>
        <Panel title="When they test">
          <HeatmapViz grid={heat} />
          <p className="mb-0 mt-2 text-[12px] text-mute">Day-2 reminders go out at each tester’s usual time.</p>
        </Panel>
      </div>

      <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Panel title="Where testers are" action={<span className="text-[12.5px] text-mute">{k.joined} testers · {geo.filter((g) => g.country !== "··").length} countries</span>}>
          {geo.length ? <GeoMap rows={geo} /> : <Empty title="No testers yet">Countries light up as testers join.</Empty>}
        </Panel>
        <Panel title="Tester mix" action={<span className="text-[12.5px] text-mute">{mix?.total ?? 0} testers</span>}>
          {mix && mix.total ? (
            <div className="flex flex-col gap-4">
              <div><h3 className="m-0 mb-1 text-[12px] font-bold uppercase tracking-wide text-mute">Skills</h3><MeterList items={items(mix.skills)} total={mix.total} max={6} /></div>
              <div><h3 className="m-0 mb-1 text-[12px] font-bold uppercase tracking-wide text-mute">Devices</h3><MeterList items={items(mix.devices).map((d) => ({ ...d, label: deviceLabel(d.label) }))} total={mix.total} max={5} /></div>
            </div>
          ) : <Empty title="No testers yet">Matched by skills, devices, language and past insight.</Empty>}
        </Panel>
      </div>

      <Panel title="About this test">
        <div className="grid gap-3 text-[13px] sm:grid-cols-2">
          <div><div className="text-mute">Product</div><a className="link break-all" href={test.product_url} target="_blank" rel="noopener noreferrer">{test.product_url}</a></div>
          <div><div className="text-mute">Offer per tester (same for everyone)</div><div className="num font-semibold text-amber-ink">up to {crEur(perTester)}{test.offer_raise_pct ? ` · raised ${test.offer_raise_pct}%` : ""}</div></div>
          <div className="sm:col-span-2"><div className="text-mute">Steps</div><div>{steps.map((s) => `${s.ord}. ${s.label} (${s.verification === "sdk" ? `SDK: ${s.sdk_event}` : "recording"})`).join(" · ")}</div></div>
          {test.learning_goals.length > 0 && <div className="sm:col-span-2"><div className="text-mute">What you want to learn</div><ul className="m-0 pl-4">{test.learning_goals.map((g) => <li key={g}>{g}</li>)}</ul></div>}
        </div>
      </Panel>
    </>
  );
}

async function AiTab({ test, joined }: { test: TestRow; joined: number }) {
  const [analysis, issues, stages, struggle, media] = await Promise.all([
    latestAnalysis(test.id), rankedIssues(test.id, 12), improveStages(test.product_id), topStruggle(test.id), sessionMedia(test.id),
  ]);
  const hasRec = (sid?: string | null) => !!sid && !!media.get(sid)?.has_rec;
  const issueMoment = issues.find((i) => hasRec(i.moments?.[0]?.session_id));
  const fromAnalysis = analysis?.result.moment && hasRec(analysis.result.moment.session_id) ? analysis.result.moment : null;
  const moment = fromAnalysis
    ?? (struggle ? { session_id: struggle.session_id, t: struggle.t, label: struggle.label, quote: "", hit: "", who: struggle.name } : null)
    ?? (issueMoment ? { session_id: issueMoment.moments[0].session_id, t: issueMoment.moments[0].t, label: issueMoment.moments[0].label || issueMoment.title, quote: issueMoment.quotes?.[0]?.text?.slice(0, 140) ?? "", hit: `${issueMoment.count} of ${joined} testers hit this` } : null);
  const stageCount = new Map(stages.map((s) => [s.stage, s.n]));
  const stageTotal = stages.reduce((a, s) => a + s.n, 0);
  const items: IssueItem[] = issues.map((i) => {
    const m = i.moments?.find((x) => hasRec(x.session_id)) ?? null;
    return {
      id: i.id, title: i.title, severity: i.severity, count: i.count, quote: i.quotes?.[0]?.text?.slice(0, 220) ?? null,
      first_finder_name: i.first_finder_name, public_known: i.public_known, suggested_fix: i.suggested_fix, is_sample: i.is_sample,
      moment: m ? { session_id: m.session_id, t: Number(m.t) || 0, label: m.label } : null,
    };
  });
  return (
    <>
      <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Panel title="What the AI found" action={<RunFindings testId={test.id} label={analysis ? "Run a new analysis" : "Run AI analysis"} />}>
          {analysis ? (
            <>
              {analysis.result.summary && <p className="mt-0 text-[14px] leading-relaxed text-ink-2">{analysis.result.summary}</p>}
              <ol className="m-0 flex list-none flex-col gap-2 p-0">
                {(analysis.result.findings ?? []).map((f, i) => (
                  <li key={i} className="flex items-start gap-3 rounded-[14px] border border-line p-3">
                    <span className="num inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-page text-[12px] font-bold">{i + 1}</span>
                    <div className="min-w-0 flex-1"><div className="font-semibold">{f.title}</div><div className="text-[12.5px] text-mute">{f.evidence}</div></div>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-bold ${TAG_STYLE[f.tag] ?? "bg-page text-ink-2"}`}>{f.tag}</span>
                  </li>
                ))}
              </ol>
              <p className="mb-0 mt-2 text-[11.5px] text-faint">Gemini read {analysis.sessions_seen} sessions (recordings, think-aloud, feedback) · {new Date(analysis.created_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" })}{test.subscription !== "continuous" ? " · free plan: one AI analysis per test" : " · continuous: re-runs every " + test.analyze_every + " sessions"}</p>
            </>
          ) : (
            <Empty title={joined ? "Ready to analyse" : "Waiting for testers"}>
              {joined ? "Gemini reads every recording, transcript and feedback item and ranks what to fix." : "Share your tester link. Findings appear once people have tested."}
            </Empty>
          )}
        </Panel>
        <Panel title="Moment to watch">
          {moment ? (
            <>
              <InlineClip sessionId={moment.session_id} t={moment.t} label={moment.label} quote={moment.quote || undefined} />
              {(moment.hit || moment.who) && <p className="mb-0 mt-1 text-[12.5px] text-mute">{[moment.who, moment.hit].filter(Boolean).join(" · ")}</p>}
            </>
          ) : <Empty title="No struggle clips yet">Recordings are checked by Gemini after each session; the clip where most people get stuck shows here.</Empty>}
        </Panel>
      </div>

      <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel title="What to fix first" action={<span className="text-[12.5px] text-mute">merged from all feedback · ranked by testers × severity</span>}>
          {items.length ? <IssueList items={items} testers={joined} /> : <Empty title="No problems reported yet">Testers’ feedback is merged into ranked problems here.</Empty>}
        </Panel>
        <Panel title="Fix pipeline" action={<Link className="link text-[13px] font-semibold" href="/f/improve">Open Auto-improve →</Link>}>
          <div className="mb-3 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-page" aria-hidden>
            {STAGES.map(([key, , color]) => stageTotal && stageCount.get(key) ? <span key={key} className={color} style={{ width: `${((stageCount.get(key) ?? 0) / stageTotal) * 100}%` }} /> : null)}
          </div>
          <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3">
            {STAGES.map(([key, label, color]) => (
              <li key={key}><div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-mute"><span className={`h-2 w-2 rounded-full ${color}`} />{label}</div><div className="num text-[22px] font-extrabold">{stageCount.get(key) ?? 0}</div></li>
            ))}
          </ul>
          <p className="mb-0 mt-3 text-[12px] text-mute">Each problem gets an AI fix plan and code diff in Improve. Alpha never pushes or merges; you approve every change.</p>
        </Panel>
      </div>
    </>
  );
}

async function SessionsTab({ founderId, testId, stepsTotal, initial }: { founderId: string; testId: string; stepsTotal: number; initial?: string }) {
  const [rows, media] = await Promise.all([testSessions(founderId, testId, 200), sessionMedia(testId)]);
  const items = rows.map((r) => {
    const m = media.get(r.id);
    return { ...r, has_rec: !!m?.has_rec, struggles: m?.struggles ?? [], summary: m?.summary ?? null };
  });
  return <SessionsBrowser rows={items} stepsTotal={stepsTotal} initial={initial && isUuid(initial) ? initial : undefined} />;
}
