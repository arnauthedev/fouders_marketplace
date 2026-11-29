import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePageUser } from "@/lib/auth";
import { FounderShell } from "@/components/founder-shell";
import { Panel, Kpi, Empty, SampleBadge, fmtDuration } from "@/components/ui";
import { crEur, eur, maxPerTester } from "@/lib/credits";
import { isUuid } from "@/lib/http";
import {
  ownedTest, founderTests, testSteps, testSessions, funnel, countries, heatmap, testKpis, rankedIssues, improveStages, latestAnalysis, topStruggle,
} from "@/lib/founder-queries";
import { testerMix } from "@/lib/matching";
import { FunnelChart, CountryBars, Heatmap } from "../../_founder/charts";
import { AutoRefresh, RunFindings, AskResults, RaiseOffer, TestStatus, CopyLink } from "../../_founder/widgets";
import { SessionTable } from "../../_founder/session-table";

export const metadata = { title: "Overview" };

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

export default async function OverviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const user = await requirePageUser("founder", `/f/tests/${id}`);
  const test = await ownedTest(user.id, id);
  if (!test) notFound();
  const steps = await testSteps(id);
  const [tests, kpis, fun, ctry, heat, issues, stages, analysis, struggle, sessions, mix] = await Promise.all([
    founderTests(user.id), testKpis(id), funnel(id, steps), countries(id), heatmap(id), rankedIssues(id), improveStages(test.product_id),
    latestAnalysis(id), topStruggle(id), testSessions(user.id, id, 8), testerMix(id).catch(() => null),
  ]);
  const k = kpis!;
  const perTester = maxPerTester(steps.map((s) => s.credits), test.feedback_pool, test.first_finder_bonus, test.offer_raise_pct);
  const completion = k.joined ? Math.round((k.finished / k.joined) * 100) : 0;
  const hoursLive = test.published_at ? (Date.now() - new Date(test.published_at).getTime()) / 3.6e6 : 0;
  const slow = test.status === "live" && hoursLive >= 2 && k.joined < test.spots * Math.min(1, hoursLive / 24) * 0.5;
  const issueMoment = issues.find((i) => i.moments?.[0]?.session_id);
  const moment = analysis?.result.moment
    ?? (struggle ? { session_id: struggle.session_id, t: struggle.t, label: struggle.label, quote: "", hit: "", who: struggle.name } : null)
    ?? (issueMoment ? { session_id: issueMoment.moments[0].session_id, t: issueMoment.moments[0].t, label: issueMoment.moments[0].label || issueMoment.title, quote: issueMoment.quotes?.[0]?.text?.slice(0, 140) ?? "", hit: `${issueMoment.count} of ${k.joined} testers hit this` } : null);
  const stageCount = new Map(stages.map((s) => [s.stage, s.n]));
  const stageTotal = stages.reduce((a, s) => a + s.n, 0);
  const inviteUrl = `/t/tests/${test.id}?ch=founder-invite`;

  return (
    <FounderShell user={user} title={`${greeting()}, ${user.name.split(" ")[0] || "there"}!`} actions={<CopyLink url={inviteUrl} />}>
      <AutoRefresh seconds={10} />
      <div className="flex flex-wrap items-center gap-2.5">
        <nav aria-label="Your tests" className="flex flex-wrap gap-1.5">
          {tests.slice(0, 6).map((t) => (
            <Link key={t.id} href={`/f/tests/${t.id}`} aria-current={t.id === id ? "page" : undefined}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-[13px] font-semibold no-underline ${t.id === id ? "border-ink bg-white text-ink" : "border-line bg-subtle text-ink-2 hover:bg-white"}`}>
              {t.title.toLowerCase().startsWith(t.product_name.toLowerCase()) ? t.title.slice(0, 40) : `${t.product_name} · ${t.title.slice(0, 30)}`}
              {t.status !== "live" && <span className="text-[11px] font-medium text-mute">({t.status})</span>}
            </Link>
          ))}
        </nav>
        {test.is_sample && <SampleBadge />}
        <div className="flex-1" />
        <TestStatus testId={id} status={test.status} />
        <Link href="/f/tests/new" className="inline-flex h-10 items-center rounded-xl bg-ink px-4 text-[13.5px] font-bold text-white no-underline">+ New test</Link>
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

      <section aria-label="Key numbers" className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-3.5">
        <Kpi label="Testers finished" value={`${k.finished}/${test.spots}`} sub={`${k.in_progress} in progress · ${completion}% completion`} />
        <Kpi label="Avg insight score" tone="cobalt" value={k.avg_insight ?? "—"} sub={`${k.feedback_n} feedback ${k.feedback_n === 1 ? "item" : "items"} · 4 public rules`} />
        <Kpi label="Time in your app" value={k.seconds ? fmtDuration(k.seconds) : "—"} sub={k.joined ? `${Math.round(k.seconds / 60 / Math.max(1, k.joined))} min / tester` : "No sessions yet"} />
        <Kpi label="Owed to testers" tone="amber" value={eur(k.owed)} sub={<span className="text-amber-ink">{k.owed_n} waiting · earned {crEur(k.earned)} of {crEur(test.budget_cap_credits)} cap</span>} />
      </section>

      <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <Panel title="Testers per step">
          {steps.length ? (
            <>
              <div className="mb-2 flex flex-wrap gap-3 text-[12px] text-mute"><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-cobalt" />Got through</span><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-rose" />Struggled</span></div>
              <div className="mb-3 flex flex-wrap items-baseline gap-2"><span className="num text-[26px] font-extrabold">{completion}%</span><span className="text-[13px] text-mute">finished every step · {k.steps_verified} steps verified{fun.source === "postgres" ? "" : " · live from ClickHouse"}</span></div>
              <FunnelChart rows={fun.rows} total={Math.max(k.joined, test.spots)} />
            </>
          ) : <Empty title="No steps" />}
        </Panel>

        <Panel title="What the AI found" action={<RunFindings testId={id} label={analysis ? "Refresh" : "Run AI analysis"} />}>
          {analysis ? (
            <>
              {analysis.result.summary && <p className="mt-0 text-[13.5px] leading-relaxed text-ink-2">{analysis.result.summary}</p>}
              <ol className="m-0 flex list-none flex-col gap-2 p-0">
                {(analysis.result.findings ?? []).map((f, i) => (
                  <li key={i} className="flex items-start gap-3 rounded-[14px] border border-line p-3">
                    <span className="num inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-page text-[12px] font-bold">{i + 1}</span>
                    <div className="min-w-0 flex-1"><div className="font-semibold">{f.title}</div><div className="text-[12.5px] text-mute">{f.evidence}</div></div>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11.5px] font-bold ${TAG_STYLE[f.tag] ?? "bg-page text-ink-2"}`}>{f.tag}</span>
                  </li>
                ))}
              </ol>
              <p className="mb-0 mt-2 text-[11.5px] text-faint">Analysed {analysis.sessions_seen} sessions · {new Date(analysis.created_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}{test.subscription !== "continuous" ? " · free plan: one AI analysis per test" : ""}</p>
            </>
          ) : (
            <Empty title={k.joined ? "Ready to analyse" : "Waiting for testers"}>
              {k.joined ? "Gemini reads every recording, transcript and feedback item and ranks what to fix." : "Share your tester link. Findings appear once people have tested."}
            </Empty>
          )}
        </Panel>
      </div>

      <div className="grid gap-4 [&>*]:min-w-0 lg:grid-cols-3">
        <Panel title="Moment to watch" action={moment ? <Link className="link text-[13px] font-semibold" href={`/f/sessions/${moment.session_id}?t=${Math.floor(moment.t)}`}>Open session →</Link> : null}>
          {moment ? (
            <Link href={`/f/sessions/${moment.session_id}?t=${Math.floor(moment.t)}`} className="block no-underline">
              <div className="relative flex aspect-video items-center justify-center rounded-[14px] bg-ink text-white">
                <span className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-rose px-2.5 py-1 text-[11.5px] font-bold"><span className="h-1.5 w-1.5 rounded-full bg-white" />{moment.label}</span>
                <span aria-hidden className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-white/15 text-xl">▶</span>
                <span className="num absolute bottom-3 right-3 text-[12px]">{fmtDuration(moment.t)}</span>
              </div>
              {(moment.quote || moment.hit) && <p className="mb-0 mt-2 text-[13px] text-ink-2">{moment.quote ? `“${moment.quote}”` : ""} <span className="text-mute">{moment.hit ? `· ${moment.hit}` : ""}</span></p>}
            </Link>
          ) : <Empty title="No struggle clips yet">Recordings are checked by Gemini after each session.</Empty>}
        </Panel>
        <Panel title="Where testers are" action={<span className="text-[12.5px] text-mute">{k.joined} testers</span>}>
          {ctry.length ? <CountryBars rows={ctry} /> : <Empty title="No testers yet" />}
        </Panel>
        <Panel title="When they test" action={<span className="text-[12.5px] text-mute">sessions, Berlin time</span>}>
          <Heatmap grid={heat} />
        </Panel>
      </div>

      <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Panel title="What to fix first" action={<Link className="link text-[13px] font-semibold" href="/f/improve">Improve →</Link>}>
          {issues.length ? (
            <ol className="m-0 flex list-none flex-col gap-2 p-0">
              {issues.slice(0, 5).map((i) => (
                <li key={i.id} className="rounded-[14px] border border-line p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${i.severity >= 3 ? "bg-rose-tint text-rose-ink" : "bg-page text-ink-2"}`}>{["", "Minor", "Moderate", "Major", "Blocker"][i.severity]}</span>
                    <span className="font-semibold">{i.title}</span>
                    <span className="text-[12px] text-mute">· {i.count} {i.count === 1 ? "tester" : "testers"}</span>
                    {i.public_known && <span className="text-[11.5px] text-mute">· already public</span>}
                    {i.is_sample && <SampleBadge />}
                  </div>
                  {i.quotes?.[0]?.text && <p className="mb-0 mt-1.5 text-[13px] text-ink-2">“{i.quotes[0].text.slice(0, 200)}”</p>}
                  <div className="mt-1.5 flex flex-wrap gap-x-3 text-[12px] text-mute">
                    {i.first_finder_name && <span>First found by {i.first_finder_name}</span>}
                    {i.moments?.[0] && <Link className="link" href={`/f/sessions/${i.moments[0].session_id}?t=${Math.floor(i.moments[0].t)}`}>Watch the moment</Link>}
                    {i.suggested_fix && <span>Fix: {i.suggested_fix.slice(0, 140)}</span>}
                  </div>
                </li>
              ))}
            </ol>
          ) : <Empty title="No problems reported yet">Testers' feedback is merged into ranked problems here.</Empty>}
        </Panel>
        <div className="flex flex-col gap-4">
          <Panel title="Tester mix">
            {mix && mix.total ? (
              <div className="flex flex-col gap-2 text-[13px]">
                {([["Skills", mix.skills], ["Devices", mix.devices]] as const).map(([label, m]) => (
                  <div key={label}><div className="mb-1 text-[12px] font-semibold text-mute">{label}</div>
                    <div className="flex flex-wrap gap-1.5">{Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([key, n]) => <span key={key} className="rounded-full bg-page px-2.5 py-1 text-[12px]">{key} <span className="num font-bold">{n}</span></span>)}</div>
                  </div>
                ))}
              </div>
            ) : <Empty title="No testers yet">Matched by skills, devices, language and past insight.</Empty>}
          </Panel>
          <Panel title="Ask your results"><AskResults testId={id} /></Panel>
        </div>
      </div>

      <div className="grid gap-4 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel title="Sessions" action={<Link className="link text-[13px] font-semibold" href={`/f/sessions?test=${id}`}>View all</Link>} pad={false}>
          <SessionTable rows={sessions} stepsTotal={steps.length} compact />
        </Panel>
        <Panel title="Issue status" action={<Link className="link text-[13px] font-semibold" href="/f/improve">View all</Link>}>
          <div className="mb-3 flex h-2.5 overflow-hidden rounded-full bg-page" aria-hidden>
            {STAGES.map(([key, , color]) => stageTotal ? <span key={key} className={color} style={{ width: `${((stageCount.get(key) ?? 0) / stageTotal) * 100}%` }} /> : null)}
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {STAGES.map(([key, label, color]) => (
              <div key={key}><div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-mute"><span className={`h-2 w-2 rounded-full ${color}`} />{label}</div><div className="num text-[22px] font-extrabold">{stageCount.get(key) ?? 0}</div></div>
            ))}
          </div>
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
    </FounderShell>
  );
}
