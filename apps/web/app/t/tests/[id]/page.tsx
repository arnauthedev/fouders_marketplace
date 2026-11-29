import Link from "next/link";
import { notFound } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { isUuid } from "@/lib/http";
import { matchForTest } from "@/lib/matching";
import { crEur, raised } from "@/lib/credits";
import { TesterShell } from "@/components/tester-shell";
import { SampleBadge } from "@/components/ui";
import { Cover, kindLabel, initials } from "../../_components/cover";
import { JoinPanel, type JoinOption } from "../../_components/join-panel";
import { continueHref } from "../../_lib";

export const dynamic = "force-dynamic";

type Test = {
  id: string; title: string; summary: string; product_url: string; status: string; founder_id: string; learning_goals: unknown;
  join_options: JoinOption[]; reward_type: string; perk_description: string; perk_value_eur: string; est_minutes: number; days: number;
  offer_raise_pct: number; is_sample: boolean; verification_level: string;
};

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return { title: "Test" };
  const t = await one<{ title: string }>("SELECT title FROM tests WHERE id = $1 AND status = 'live'", [id]);
  return { title: t ? `Test ${t.title}` : "Test" };
}

function dayLabel(d: number) {
  return d === 0 ? "Today" : d === 1 ? "Tomorrow, we remind you" : `Day ${d + 1}, we remind you`;
}
function goalText(g: unknown): string {
  if (typeof g === "string") return g;
  if (g && typeof g === "object") {
    const o = g as Record<string, unknown>;
    return String(o.text ?? o.goal ?? o.question ?? o.label ?? "");
  }
  return "";
}

export default async function TestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const user = await currentUser();
  const t = await one<Test>(
    `SELECT id, title, summary, product_url, status, founder_id, learning_goals, join_options, reward_type, perk_description,
            perk_value_eur, est_minutes, days, offer_raise_pct, is_sample, verification_level FROM tests WHERE id = $1`,
    [id],
  );
  if (!t) notFound();
  const mySession = user
    ? await one<{ id: string; status: string; test_id: string }>("SELECT id, status, test_id FROM sessions WHERE test_id = $1 AND tester_id = $2", [id, user.id])
    : null;
  const isOwner = user?.id === t.founder_id;
  if (t.status !== "live" && !mySession && !isOwner) notFound();

  const [match, steps, founder] = await Promise.all([
    matchForTest(user?.role === "tester" ? user.id : null, id),
    q<{ id: string; ord: number; label: string; description: string; credits: number; day_offset: number }>(
      "SELECT id, ord, label, description, credits, day_offset FROM steps WHERE test_id = $1 ORDER BY ord",
      [id],
    ),
    one<{ name: string; tests: number; pay_hours: number | null }>(
      `SELECT u.name, (SELECT count(*)::int FROM tests WHERE founder_id = u.id AND status <> 'draft') AS tests,
              (SELECT round(avg(extract(epoch FROM (pa.marked_paid_at - s.finished_at)) / 3600))::int
                 FROM payouts pa JOIN tests tt ON tt.id = pa.test_id JOIN sessions s ON s.test_id = pa.test_id AND s.tester_id = pa.tester_id
                WHERE tt.founder_id = u.id AND pa.status = 'paid' AND s.finished_at IS NOT NULL AND pa.marked_paid_at > s.finished_at) AS pay_hours
       FROM users u WHERE u.id = $1`,
      [t.founder_id],
    ),
  ]);
  if (!match) notFound();
  const m = match.test;
  const days = Math.max(t.days, 1 + Math.max(0, ...steps.map((s) => s.day_offset)));
  const timeText = `about ${t.est_minutes} min${days > 1 ? ` over ${days} days` : ""}`;
  const perk = t.perk_description || "a perk";
  const payText =
    t.reward_type === "cash"
      ? "Paid as cash, directly by the founder"
      : t.reward_type === "perk"
        ? `Paid as ${perk}${Number(t.perk_value_eur) ? ` (worth €${Number(t.perk_value_eur).toFixed(2)})` : ""}`
        : `Paid as cash or ${perk}, your choice`;
  const host = (() => {
    try {
      return new URL(t.product_url).host;
    } catch {
      return t.product_url;
    }
  })();
  const goals = (Array.isArray(t.learning_goals) ? t.learning_goals : []).map(goalText).filter(Boolean).slice(0, 6);

  let state: "visitor" | "founder" | "tester" | "joined" | "done" = "visitor";
  if (user?.role === "founder") state = "founder";
  else if (mySession?.status === "done" || mySession?.status === "abandoned") state = "done";
  else if (mySession) state = "joined";
  else if (user) state = "tester";

  const stepBadge = "num inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-[12.5px] font-bold shadow-[0_0_0_1px_rgba(24,24,27,0.08)]";

  return (
    <TesterShell user={user?.role === "tester" ? user : null}>
      <div className="mb-4 flex items-center gap-3">
        <Link href="/t/discover" className="inline-flex h-10 items-center rounded-full bg-white px-3.5 text-[13.5px] font-semibold text-ink no-underline shadow-[0_0_0_1px_rgba(24,24,27,0.08)]">
          ← Discover
        </Link>
        {t.is_sample && <SampleBadge />}
      </div>
      <div className="flex flex-wrap items-start gap-5">
        <div className="flex min-w-0 flex-[3_1_560px] flex-col gap-4">
          <section aria-label="Product" className="overflow-hidden rounded-[18px] bg-white p-3.5 shadow-card">
            <Cover cover={m.cover} category={m.category} id={m.id} height={300} widthPct={72} className="rounded-[14px]" />
          </section>
          <section aria-label="What you'll do" className="rounded-[18px] bg-white px-5 py-[18px] shadow-card">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="m-0 text-[17px] font-extrabold">What you&apos;ll do</h2>
              <span className="text-[13px] text-mute">{timeText}</span>
            </div>
            <ol className="m-0 flex list-none flex-col gap-2 p-0">
              {steps.map((s, i) => (
                <li key={s.id} className="flex items-center gap-3 rounded-[14px] bg-subtle px-3 py-2.5">
                  <span className={stepBadge}>{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{s.label}</div>
                    <div className="text-[12.5px] text-mute">
                      {s.description ? `${s.description} · ` : ""}
                      {dayLabel(s.day_offset)}
                    </div>
                  </div>
                  <span className="num whitespace-nowrap text-[13px] font-bold text-amber-ink">{raised(s.credits, t.offer_raise_pct)} cr</span>
                </li>
              ))}
              <li className="flex items-center gap-3 rounded-[14px] bg-subtle px-3 py-2.5">
                <span className={stepBadge}>{steps.length + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">Short voice interview</div>
                  <div className="text-[12.5px] text-mute">Scored on 4 public rules: specific, reproducible, new, actionable</div>
                </div>
                <span className="num whitespace-nowrap text-[13px] font-bold text-amber-ink">up to {m.feedbackPool + m.firstFinder} cr</span>
              </li>
            </ol>
          </section>
          {goals.length > 0 && (
            <section aria-label="What the founder wants to learn" className="rounded-[18px] bg-white px-5 py-[18px] shadow-card">
              <h2 className="m-0 mb-2 text-[15px] font-bold">What the founder wants to learn</h2>
              <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-[13.5px] text-ink-2">
                {goals.map((g, i) => (
                  <li key={i}>{g}</li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className="flex min-w-0 flex-[2_1_340px] flex-col gap-4">
          <section aria-label="About" className="rounded-[18px] bg-white px-5 py-[18px] shadow-card">
            <div className="text-[12.5px] font-semibold text-mute">{kindLabel(m.category, m.platform)}</div>
            <h1 className="m-0 mt-1 text-[28px] font-extrabold tracking-[-0.02em]">{t.title}</h1>
            <p className="mb-0 mt-2 text-[14px] leading-relaxed text-ink-2">{t.summary}</p>
            <div className="mt-3 flex items-center gap-2.5">
              <span aria-hidden className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-cobalt-tint text-[12px] font-extrabold text-cobalt">
                {initials(founder?.name ?? "")}
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{founder?.name}</div>
                <div className="text-[12.5px] text-mute">
                  Founder · {founder?.tests ?? 0} test{founder?.tests === 1 ? "" : "s"}
                  {founder?.pay_hours != null ? ` · pays testers in ~${Math.max(1, founder.pay_hours)} h` : " · new on Alpha"} · {host}
                </div>
              </div>
            </div>
            <div className="mt-4 rounded-[14px] bg-amber-tint px-4 py-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[13px] font-semibold text-amber-deep">Earn up to</span>
                <span className="num text-[20px] font-extrabold text-amber-deep">{crEur(m.maxCredits)}</span>
              </div>
              <dl className="num m-0 mt-2 flex flex-col gap-1 text-[13px] text-amber-deep">
                <div className="flex justify-between gap-2">
                  <dt>Steps</dt>
                  <dd className="m-0 font-semibold">{m.stepsCredits} cr</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt>Feedback, by insight score</dt>
                  <dd className="m-0 font-semibold">up to {m.feedbackPool} cr</dd>
                </div>
                {m.firstFinder > 0 && (
                  <div className="flex justify-between gap-2">
                    <dt>First to find a new issue</dt>
                    <dd className="m-0 font-semibold">+{m.firstFinder} cr</dd>
                  </div>
                )}
              </dl>
              <div className="mt-2 text-[12.5px] text-amber-ink">
                {payText} · {m.spotsLeft} of {m.spots} spots left. Same offer for every tester.
              </div>
            </div>
            {user?.role === "tester" && m.reasons.length > 0 && (
              <div className="mt-3 rounded-[14px] bg-cobalt-tint px-4 py-3">
                <div className="text-[12.5px] font-bold text-cobalt">Why you&apos;re matched</div>
                <ul className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0 text-[13px] text-ink">
                  {m.reasons.map((r) => (
                    <li key={r}>· {r}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>
          <JoinPanel
            testId={t.id}
            state={state}
            options={t.join_options?.length ? t.join_options : [{ kind: "web" }]}
            productHost={host}
            founderName={founder?.name ?? "the founder"}
            timeText={timeText}
            excluded={state === "tester" ? match.excluded : null}
            continueHref={mySession ? continueHref(mySession) : null}
            sdk={t.verification_level === "sdk"}
          />
        </aside>
      </div>
    </TesterShell>
  );
}
