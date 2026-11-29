import Link from "next/link";
import { Brand } from "@/components/brand";
import { currentUser } from "@/lib/auth";
import { crEur } from "@/lib/credits";

export const metadata = { title: { absolute: "Alpha · real testers, paid for real insight" } };

const HOW = [
  { n: "01", title: "Paste your link", body: "AI reads your product and market, then drafts who should test, the steps and a fair budget split.", tech: "Tavily research · Gemini" },
  { n: "02", title: "Matched testers try it", body: "People who fit your product use it on their own device while thinking aloud, over one or two days.", tech: "Gradium voice · matching" },
  { n: "03", title: "Every step verified", body: "The AI watches each recording, or your SDK events, to confirm steps and mark the exact moments people struggled.", tech: "Gemini video · ClickHouse events" },
  { n: "04", title: "Fix what matters", body: "Problems ranked by impact, with clips and quotes. Get a fix plan and a diff, ship it, re-test with fresh eyes.", tech: "Insights · A/B · code drafts" },
];
// Example breakdown for the landing illustration (1 credit = €0.10). Not real data.
const EARN = [
  { label: "Signed up and onboarded", v: 5 },
  { label: "Imported a lecture note", v: 5 },
  { label: "Made 10 flashcards", v: 10 },
  { label: "Came back the next day", v: 15 },
  { label: "Feedback · insight 8.5 + first finder", v: 26, money: true },
];
const RULES = [
  ["Specific", "Names the exact screen"],
  ["Reproducible", "Says how to repeat it"],
  ["New", "Not reported before"],
  ["Actionable", "Suggests what to change"],
];

export default async function Landing() {
  const user = await currentUser().catch(() => null);
  const app = user ? (user.role === "founder" ? "/f" : "/t") : null;
  const total = EARN.reduce((a, b) => a + b.v, 0);
  return (
    <div className="min-h-dvh bg-page p-3">
      <div className="overflow-hidden rounded-[16px] bg-white shadow-card">
        <header className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-x-7 gap-y-3 px-5 py-[18px] sm:px-7">
          <div className="flex-1"><Brand /></div>
          <nav aria-label="Main" className="flex flex-wrap gap-6 text-[14px] font-semibold">
            <a href="#how" className="text-ink-2 no-underline hover:text-ink">How it works</a>
            <a href="#testers" className="text-ink-2 no-underline hover:text-ink">For testers</a>
            <Link href="/docs" className="text-ink-2 no-underline hover:text-ink">Developers</Link>
            <a href="#pricing" className="text-ink-2 no-underline hover:text-ink">Pricing</a>
            <Link href="/stats" className="text-ink-2 no-underline hover:text-ink">Live stats</Link>
          </nav>
          {app ? (
            <Link href={app} className="inline-flex min-h-[42px] items-center rounded-[12px] bg-ink px-[18px] text-[14px] font-bold text-white no-underline">Open your dashboard</Link>
          ) : (
            <>
              <Link href="/login?role=founder" className="inline-flex min-h-[42px] items-center rounded-[12px] border border-line px-3.5 text-[14px] font-semibold text-ink no-underline">Sign in</Link>
              <Link href="/login?role=founder&next=/f/tests/new" className="inline-flex min-h-[42px] items-center rounded-[12px] bg-ink px-[18px] text-[14px] font-bold text-white no-underline">Get testers</Link>
            </>
          )}
        </header>

        <section className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-12 px-5 pb-14 pt-12 sm:px-7">
          <div className="flex-[1_1_460px]">
            <span className="inline-flex items-center gap-2 rounded-full border border-line bg-subtle py-1.5 pl-1.5 pr-3 text-[13px] font-semibold text-ink-2">
              <span className="rounded-full bg-amber-tint px-2 py-0.5 text-[12px] font-bold text-amber-ink">New</span>Paid user testing for early founders
            </span>
            <h1 className="m-0 mt-5 text-[clamp(38px,5vw,62px)] font-extrabold leading-[1.02] tracking-[-0.035em]">Real users in your product by tomorrow. Paid for insight, not clicks.</h1>
            <p className="m-0 mt-5 max-w-[540px] text-[18px] leading-relaxed text-ink-2">
              Paste your link. Matched testers use your product while they think aloud, every step is verified from the recording, and the most useful feedback earns the most. You get the moments people got stuck, ranked by impact.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/login?role=founder&next=/f/tests/new" className="inline-flex min-h-[52px] items-center rounded-[14px] bg-ink px-[22px] text-[15px] font-bold text-white no-underline">Get testers · first test free</Link>
              <Link href="/login?role=tester" className="inline-flex min-h-[52px] items-center rounded-[14px] border border-line px-[22px] text-[15px] font-bold text-ink no-underline">Earn by testing</Link>
            </div>
            <div className="mt-5 flex flex-wrap gap-x-[18px] gap-y-1 text-[13px] font-medium text-mute">
              <span>✓ Pay only for steps reached</span><span>✓ We never hold your money</span><span>✓ Same fair offer for every tester</span>
            </div>
          </div>

          <div aria-label="Product preview (example)" className="relative min-h-[460px] flex-[1_1_440px]">
            <div className="absolute inset-[0_0_40px_30px] flex flex-col gap-3 rounded-[16px] border border-line bg-page p-4">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-[14px] border border-line bg-white p-3"><div className="text-[12px] text-mute">Finished every step</div><div className="num text-[26px] font-semibold tracking-tight">70%</div><div className="text-[11.5px] font-bold text-green-ink">↗ +20 pts after the fix</div></div>
                <div className="rounded-[14px] border border-line bg-white p-3"><div className="text-[12px] text-mute">Avg insight score</div><div className="num text-[26px] font-semibold tracking-tight">7.4</div><div className="text-[11.5px] font-semibold text-mute">38 feedback items</div></div>
              </div>
              <div className="flex flex-1 flex-col rounded-[14px] border border-line bg-white p-3.5">
                <div className="text-[12.5px] font-bold">Testers per step</div>
                <div className="mt-2.5 flex flex-1 items-end gap-2.5">
                  {[[10, 0], [6, 4], [7, 1], [7, 0]].map(([ok, drop], i) => (
                    <div key={i} className="flex h-full flex-1 flex-col overflow-hidden rounded-lg bg-[repeating-linear-gradient(135deg,#F4F4F5_0_3px,#F8F9FB_3px_7px)]">
                      <div style={{ flex: 10 - ok - drop }} />
                      {drop > 0 && <div className="bg-rose" style={{ flex: drop }} />}
                      <div className="bg-cobalt" style={{ flex: ok }} />
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="absolute bottom-0 left-0 w-[270px] rounded-[16px] bg-white p-3.5 shadow-[0_18px_40px_rgba(24,24,27,0.10)]">
              <div className="flex items-center justify-between"><span className="text-[12px] text-mute">Tester feedback · example</span><span className="num rounded-full bg-amber-tint px-2.5 py-0.5 text-[12px] font-semibold text-amber-ink">+26 cr</span></div>
              <div className="mt-2 text-[13.5px] leading-snug">“Scanned PDFs over 10 pages spin forever. No error. Pasting text works.”</div>
              <div className="mt-2.5 flex gap-1.5 text-[11px] font-bold"><span className="rounded-md bg-cobalt-tint px-2 py-0.5 text-cobalt">Insight 8.5</span><span className="rounded-md bg-rose-tint px-2 py-0.5 text-rose-ink">First finder</span></div>
            </div>
            <div className="absolute -right-1.5 top-6 flex items-center gap-2 rounded-[14px] bg-ink px-3 py-2.5 text-[12.5px] font-semibold text-white shadow-[0_12px_30px_rgba(24,24,27,0.18)]"><span className="h-2 w-2 rounded-full bg-rose" />Recording · 12:31 struggle</div>
          </div>
        </section>

        <div className="flex flex-wrap justify-center gap-x-9 gap-y-3 border-y border-page px-7 py-[18px] text-[13.5px] font-bold text-mute">
          <span>Built on</span><span className="text-ink">Gemini</span><span className="text-ink">Gradium voice</span><span className="text-ink">ClickHouse</span><span className="text-ink">Tavily</span><span className="text-ink">Aikido security</span>
        </div>

        <section id="how" className="mx-auto max-w-[1200px] px-5 pb-6 pt-16 sm:px-7">
          <h2 className="m-0 max-w-[640px] text-[36px] font-extrabold tracking-[-0.03em]">From link to ranked problems in a day.</h2>
          <div className="mt-7 grid grid-cols-[repeat(auto-fit,minmax(250px,1fr))] gap-3.5">
            {HOW.map((s) => (
              <div key={s.n} className="flex flex-col gap-2.5 rounded-[16px] border border-line bg-subtle p-5">
                <span className="num text-[13px] font-semibold text-cobalt">{s.n}</span>
                <h3 className="m-0 text-[18px] font-extrabold tracking-tight">{s.title}</h3>
                <p className="m-0 text-[14px] leading-relaxed text-ink-2">{s.body}</p>
                <span className="mt-auto text-[12px] font-semibold text-mute">{s.tech}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-[1200px] px-5 py-10 sm:px-7">
          <div className="flex flex-wrap items-center gap-9 rounded-[16px] bg-ink p-7 text-white sm:p-9">
            <div className="flex-[1_1_380px]">
              <div className="text-[13px] font-bold text-amber">The insight score</div>
              <h2 className="m-0 mt-2.5 text-[34px] font-extrabold tracking-[-0.03em]">Testers earn more for feedback you can act on. Never for praise.</h2>
              <p className="m-0 mt-3.5 text-[15px] leading-relaxed text-faint">Every piece of feedback is scored 0–10 on four public rules. Rewards never depend on whether the tester likes the product, so honest criticism can earn the most. The first tester to find a new issue gets a bonus, like a bug bounty.</p>
            </div>
            <div className="grid flex-[1_1_380px] grid-cols-2 gap-2.5">
              {RULES.map(([t, d]) => (
                <div key={t} className="rounded-[16px] bg-[#27272A] p-4"><div className="font-extrabold">{t}</div><div className="mt-1 text-[13px] text-faint">{d}</div></div>
              ))}
            </div>
          </div>
        </section>

        <section id="testers" className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-7 px-5 pb-10 pt-6 sm:px-7">
          <div className="flex-[1_1_380px]">
            <div className="text-[13px] font-bold text-amber-ink">For testers</div>
            <h2 className="m-0 mt-2.5 text-[34px] font-extrabold tracking-[-0.03em]">Try new products. Earn for every step and every sharp insight.</h2>
            <p className="m-0 mt-3.5 text-[15px] leading-relaxed text-ink-2">Dev tools, study apps, gym apps, games. Matched to your skills, on web, phone or desktop. Credits lock in as each step is verified, and founders pay you directly by PayPal, Revolut, bank transfer or perks. No card numbers, ever.</p>
            <Link href="/login?role=tester" className="mt-5 inline-flex min-h-12 items-center rounded-[14px] bg-amber px-5 font-extrabold text-[#1A1206] no-underline">Start earning</Link>
          </div>
          <div className="flex flex-[1_1_380px] flex-col gap-2 rounded-[16px] p-[18px] shadow-card">
            <div className="flex justify-between text-[13px] text-mute"><span>Example: a study-app test</span><span>1 credit = €0.10</span></div>
            {EARN.map((e) => (
              <div key={e.label} className={`flex justify-between gap-3 rounded-[12px] px-3 py-2.5 text-[14px] ${e.money ? "bg-amber-tint" : "bg-subtle"}`}>
                <span>{e.label}</span><strong className={`num font-semibold ${e.money ? "text-amber-ink" : "text-ink"}`}>+{e.v}</strong>
              </div>
            ))}
            <div className="mt-1 flex justify-between border-t border-page p-3 font-extrabold"><span>Total</span><span className="num">{crEur(total)}</span></div>
          </div>
        </section>

        <section className="mx-auto max-w-[1200px] px-5 py-8 sm:px-7">
          <div className="grid gap-3.5 md:grid-cols-3">
            <div className="rounded-[16px] bg-green-tint p-5">
              <div className="font-extrabold text-green-ink">Alpha never holds money</div>
              <p className="m-0 mt-1.5 text-[14px] leading-relaxed text-ink-2">Credits are a ledger. When a test ends, the founder pays each tester once, directly, and marks it paid. We never touch the money.</p>
            </div>
            <div className="rounded-[16px] bg-subtle p-5">
              <div className="font-extrabold">Same fair offer for everyone</div>
              <p className="m-0 mt-1.5 text-[14px] leading-relaxed text-ink-2">Every tester sees the same base offer. If a test fills slowly, the founder can raise it, for everyone. Bonuses (level, first finder) are visible.</p>
            </div>
            <div className="rounded-[16px] bg-subtle p-5">
              <div className="font-extrabold">Recordings stay private</div>
              <p className="m-0 mt-1.5 text-[14px] leading-relaxed text-ink-2">Testers agree before anything is recorded. Only the founder of that test sees it, and testers can delete theirs at any time.</p>
            </div>
          </div>
        </section>

        <section id="pricing" className="mx-auto max-w-[1200px] px-5 pb-16 pt-10 sm:px-7">
          <h2 className="m-0 text-[36px] font-extrabold tracking-[-0.03em]">Simple pricing</h2>
          <div className="mt-6 grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-3.5">
            <div className="rounded-[16px] p-[22px] shadow-card"><div className="font-extrabold">First test</div><div className="num mt-2 text-[34px] font-semibold">€0</div><div className="mt-2 text-[14px] leading-relaxed text-ink-2">Up to 10 testers, recordings and one AI analysis. You only reward testers for the steps they reach.</div></div>
            <div className="rounded-[16px] border-2 border-ink p-[21px]"><div className="font-extrabold">Per tester</div><div className="num mt-2 text-[34px] font-semibold">€2<span className="text-[15px] text-mute"> / finished tester</span></div><div className="mt-2 text-[14px] leading-relaxed text-ink-2">Plus the rewards you set, paid by you directly. Unused budget is never charged.</div></div>
            <div className="rounded-[16px] p-[22px] shadow-card"><div className="font-extrabold">Continuous improvement</div><div className="num mt-2 text-[34px] font-semibold">€49<span className="text-[15px] text-mute"> / month per product</span></div><div className="mt-2 text-[14px] leading-relaxed text-ink-2">SDK analytics, A/B tests, AI analysis after every few sessions and each release, fix drafts from your code, re-tests.</div></div>
          </div>
        </section>

        <footer className="border-t border-page">
          <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-x-6 gap-y-2 px-5 py-6 text-[13px] text-mute sm:px-7">
            <span className="flex-1">Alpha · built at the Big Berlin Hack. 1 credit = €0.10.</span>
            <Link href="/stats" className="font-semibold text-ink-2 no-underline hover:text-ink">Live stats</Link>
            <Link href="/docs" className="font-semibold text-ink-2 no-underline hover:text-ink">SDK &amp; events</Link>
            <Link href="/login?role=tester" className="font-semibold text-ink-2 no-underline hover:text-ink">Earn by testing</Link>
            <Link href="/login?role=founder" className="font-semibold text-ink-2 no-underline hover:text-ink">Get testers</Link>
          </div>
        </footer>
      </div>
    </div>
  );
}
