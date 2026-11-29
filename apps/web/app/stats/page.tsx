import Link from "next/link";
import { Brand } from "@/components/brand";
import { publicStats } from "@/lib/stats";
import { eur, crEur } from "@/lib/credits";
import { timeAgo } from "@/components/ui";
import { AutoRefresh } from "./auto-refresh";

export const metadata = { title: "Live stats", description: "Alpha's marketplace numbers, live: matches, founders, testers, money paid directly to testers, and where people came from." };
export const dynamic = "force-dynamic";

const CHANNEL_NAMES: Record<string, string> = {
  direct: "Direct / unknown", reddit: "Reddit", "founder-referral": "Founder referrals", friends: "Friends",
  "tu-berlin-discord": "TU Berlin Discord", "uni-slack": "Uni Slack", "student-job-board": "Student job boards",
  "berlin-founders-whatsapp": "Berlin founder WhatsApp", linkedin: "LinkedIn", x: "X / Twitter", hackathon: "Hackathon", "bbh-venue": "Big Berlin Hack (venue QR)",
};
const channelName = (c: string) => CHANNEL_NAMES[c] ?? c.replace(/[-_]+/g, " ").replace(/^\w/, (x) => x.toUpperCase());
const fmtMin = (m: number | null) => (m === null ? "–" : m < 60 ? `${Math.round(m)} min` : m < 48 * 60 ? `${(m / 60).toFixed(1)} h` : `${Math.round(m / 1440)} d`);

export default async function StatsPage() {
  const s = await publicStats();
  const r = s.real;
  const maxCh = Math.max(1, ...s.channels.map((c) => c.founders + c.testers));
  const hasSample = s.sample.matches + s.sample.testers > 0;
  return (
    <div className="min-h-dvh bg-page p-3">
      <AutoRefresh seconds={15} />
      <div className="overflow-hidden rounded-[16px] bg-white shadow-card">
        <header className="mx-auto flex max-w-[1180px] flex-wrap items-center gap-3.5 px-5 py-[18px] sm:px-7">
          <div className="flex-1"><Brand /></div>
          <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-ink-2"><span className="h-2 w-2 animate-pulse rounded-full bg-green" />Live · updates every 15 s</span>
          <Link href="/" className="text-[13px] font-semibold text-ink-2 no-underline hover:text-ink">What is Alpha?</Link>
        </header>
        <main className="mx-auto flex max-w-[1180px] flex-col gap-[18px] px-5 pb-12 pt-4 sm:px-7">
          <div>
            <h1 className="m-0 text-[clamp(30px,5vw,44px)] font-extrabold leading-[1.05] tracking-[-0.035em]">Built in public, counted live</h1>
            <p className="m-0 mt-2 max-w-[680px] text-[14.5px] text-ink-2">Real people only. Every number below comes straight from the database; demo sample data is never counted here.</p>
          </div>

          <section aria-label="Totals" className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-3.5">
            <div className="rounded-[16px] bg-ink p-[18px] text-white">
              <div className="text-[13px] text-faint">Matches completed</div>
              <div className="num mt-1.5 text-[44px] font-semibold tracking-[-0.04em]">{r.matches}</div>
              <div className="text-[12.5px] text-faint">a tester reached every step and gave feedback</div>
            </div>
            <div className="rounded-[16px] p-[18px] shadow-card">
              <div className="text-[13px] text-mute">Founders</div>
              <div className="num mt-1.5 text-[44px] font-semibold tracking-[-0.04em]">{r.founders}</div>
              <div className="text-[12.5px] text-mute">{r.tests} test{r.tests === 1 ? "" : "s"} published</div>
            </div>
            <div className="rounded-[16px] p-[18px] shadow-card">
              <div className="text-[13px] text-mute">Testers</div>
              <div className="num mt-1.5 text-[44px] font-semibold tracking-[-0.04em]">{r.testers}</div>
              <div className="text-[12.5px] text-mute">median time to first finding: {fmtMin(r.medianFirstFindingMin)}</div>
            </div>
            <div className="rounded-[16px] border border-[#F6DFA6] bg-amber-tint p-[18px]">
              <div className="text-[13px] text-amber-ink">Paid to testers, directly</div>
              <div className="num mt-1.5 text-[44px] font-semibold tracking-[-0.04em] text-amber-deep">{eur(r.paidCredits)}</div>
              <div className="text-[12.5px] text-amber-ink">{eur(r.owedCredits)} owed · {r.avgInsight !== null ? `average insight ${r.avgInsight}` : "no feedback yet"}</div>
            </div>
          </section>

          <div className="flex flex-wrap items-stretch gap-[18px]">
            <section aria-label="Channels" className="min-w-0 flex-[3_1_480px] rounded-[16px] p-5 shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <h2 className="m-0 text-[16px] font-extrabold">Where people came from</h2>
                <div className="flex gap-3.5 text-[12.5px] text-mute">
                  <span className="inline-flex items-center gap-1.5"><span className="h-[11px] w-[11px] rounded-[3px] bg-ink" />Founders</span>
                  <span className="inline-flex items-center gap-1.5"><span className="h-[11px] w-[11px] rounded-[3px] bg-cobalt" />Testers</span>
                </div>
              </div>
              {s.channels.length ? (
                <div className="mt-4 flex flex-col gap-3">
                  {s.channels.map((c) => (
                    <div key={c.channel} className="grid grid-cols-[minmax(0,110px)_minmax(0,1fr)_48px] items-center gap-2.5 sm:grid-cols-[minmax(0,180px)_minmax(0,1fr)_56px] sm:gap-3.5">
                      <span className="truncate text-[13.5px] font-semibold">{channelName(c.channel)}</span>
                      <div className="flex h-3.5 gap-[3px]">
                        {c.founders > 0 && <span className="rounded bg-ink" style={{ width: `${(c.founders / maxCh) * 100}%` }} />}
                        {c.testers > 0 && <span className="rounded bg-cobalt" style={{ width: `${(c.testers / maxCh) * 100}%` }} />}
                      </div>
                      <span className="num text-right text-[13px] text-ink-2">{c.founders} · {c.testers}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-4 text-[13.5px] text-mute">No sign-ups yet. Every invite link carries a channel tag (<code className="font-mono">?ch=…</code>), so they show up here.</p>
              )}
            </section>

            <section aria-label="Changes" className="min-w-0 flex-[2_1_340px] rounded-[16px] p-5 shadow-card">
              <h2 className="m-0 mb-3.5 text-[16px] font-extrabold">What users told us → what we changed</h2>
              {s.changes.length ? (
                <ol className="m-0 flex list-none flex-col gap-3.5 p-0">
                  {s.changes.map((x, i) => (
                    <li key={i} className="grid grid-cols-[66px_minmax(0,1fr)] gap-3">
                      <span className="num pt-0.5 text-[12px] text-mute">{new Date(x.at).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" })}</span>
                      <div>
                        <div className="text-[13.5px] leading-normal"><span className="font-bold capitalize">{x.who}:</span> “{x.said}”</div>
                        <div className="mt-0.5 text-[13px] font-semibold leading-normal text-cobalt">→ {x.changed}</div>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="m-0 text-[13.5px] text-mute">Our first users’ feedback and what we changed because of it will be logged here.</p>
              )}
            </section>
          </div>

          <div className="flex flex-wrap items-stretch gap-[18px]">
            <section aria-label="Recent matches" className="min-w-0 flex-[3_1_480px] rounded-[16px] p-[18px_20px] shadow-card">
              <h2 className="m-0 mb-3 text-[16px] font-extrabold">Latest matches</h2>
              {s.recent.length ? (
                <div className="grid grid-cols-[repeat(auto-fit,minmax(230px,1fr))] gap-2.5">
                  {s.recent.map((m, i) => (
                    <div key={i} className="flex flex-col gap-1 rounded-[14px] bg-subtle px-3.5 py-3">
                      <div className="flex justify-between text-[12px] text-mute"><span>{m.at ? timeAgo(m.at) : ""}</span><span className="num text-amber-ink">+{crEur(m.credits)}</span></div>
                      <div className="font-bold">A tester finished “{m.title}”</div>
                      <div className="text-[12.5px] text-mute">via {channelName(m.channel)}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="m-0 text-[13.5px] text-mute">The first completed test will appear here.</p>
              )}
            </section>
            <section aria-label="Matching live" className="min-w-0 flex-[2_1_340px] rounded-[16px] p-[18px_20px] shadow-card">
              <h2 className="m-0 mb-1 text-[16px] font-extrabold">Matching, live</h2>
              <p className="m-0 mb-3 text-[12.5px] text-mute">Why testers were matched to tests (pseudonymous). Same base offer for everyone.</p>
              {s.live.length ? (
                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                  {s.live.map((m, i) => (
                    <li key={i} className="flex items-center gap-3 rounded-[12px] bg-subtle px-3 py-2">
                      <span className="num inline-flex h-9 w-12 shrink-0 items-center justify-center rounded-[10px] bg-cobalt-tint text-[13px] font-bold text-cobalt">{Math.round(m.score)}</span>
                      <span className="min-w-0 text-[12.5px]"><span className="font-semibold">{m.who}</span> → {m.title}<span className="block truncate text-mute">{m.reason}</span></span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="m-0 text-[13.5px] text-mute">Match scores appear as testers browse tests.</p>
              )}
            </section>
          </div>

          {hasSample && (
            <section aria-label="Demo data" className="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-[14px] border border-dashed border-line px-4 py-3 text-[12.5px] text-mute">
              <span className="font-bold uppercase tracking-wide">Demo data · not counted above</span>
              <span className="num">{s.sample.matches} sample matches</span>
              <span className="num">{s.sample.founders} sample founders · {s.sample.testers} sample testers</span>
              <span className="num">{eur(s.sample.paidCredits)} sample paid</span>
            </section>
          )}

          <footer className="flex flex-wrap gap-4 pt-2 text-[13px] text-mute">
            <span>Alpha never holds money: founders pay testers directly. 1 credit = €0.10.</span>
            <Link className="link" href="/">Home</Link>
            <Link className="link" href="/docs">Developers</Link>
            <span>Updated {new Date(s.at).toLocaleTimeString("en-GB", { timeZone: "Europe/Berlin" })}</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
