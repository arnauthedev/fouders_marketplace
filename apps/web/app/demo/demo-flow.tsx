"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Brand } from "@/components/brand";
import { crEur } from "@/lib/credits";

// A 30-second, self-contained simulation of the tester side (no sign-in, nothing stored): value prop -> match -> 3 guided steps -> feedback -> reward.
type Screen = "intro" | "match" | "test" | "feedback" | "reward";
const ROLES = ["Designer", "Developer", "Student", "Something else"];
const STEPS = [
  { label: "Sign up", credits: 10, hint: "Tap “Sign up free”" },
  { label: "Start an invoice", credits: 15, hint: "Tap “New invoice”" },
  { label: "Send it", credits: 15, hint: "Tap “Send invoice”" },
];
const FEEDBACK = [
  { id: "fee", label: "The fee only showed up after I sent it", score: 8.5 },
  { id: "steps", label: "Too many steps to send one invoice", score: 7 },
  { id: "ok", label: "Nothing, it was smooth", score: 5 },
];
const FEEDBACK_POOL = 20; // max feedback credits per tester (same rule as real tests: score/10 x pool)

function Pulse({ children }: { children: React.ReactNode }) {
  return <span className="relative inline-flex w-full"><span className="absolute inset-0 animate-ping rounded-full bg-cobalt/30" aria-hidden />{children}</span>;
}

export function DemoFlow() {
  const [screen, setScreen] = useState<Screen>("intro");
  const [role, setRole] = useState("");
  const [step, setStep] = useState(0); // 0..3, number of steps completed
  const [fb, setFb] = useState("");
  const [note, setNote] = useState("");
  const [secs, setSecs] = useState(0);
  const t0 = useRef<number | null>(null);
  const [final, setFinal] = useState(0);

  useEffect(() => {
    if (screen === "intro" || screen === "reward") return;
    const t = setInterval(() => t0.current && setSecs(Math.floor((Date.now() - t0.current) / 1000)), 500);
    return () => clearInterval(t);
  }, [screen]);

  const stepCredits = STEPS.slice(0, step).reduce((a, s) => a + s.credits, 0);
  const chosen = FEEDBACK.find((f) => f.id === fb);
  const score = chosen ? Math.min(9.5, chosen.score + (note.trim().length >= 15 ? 1 : 0)) : 0;
  const bonus = Math.round((score / 10) * FEEDBACK_POOL);
  const total = stepCredits + (screen === "reward" ? bonus : 0);

  const start = () => { t0.current = Date.now(); setSecs(0); setScreen("match"); };
  const reset = () => { setScreen("intro"); setRole(""); setStep(0); setFb(""); setNote(""); setSecs(0); t0.current = null; };
  const finish = () => { setFinal(t0.current ? Math.round((Date.now() - t0.current) / 1000) : 0); setScreen("reward"); };
  const next = () => { const n = step + 1; setStep(n); };

  return (
    <div className="min-h-dvh bg-page px-4 pb-10 pt-5">
      <div className="mx-auto flex max-w-[440px] flex-col gap-4">
        <div className="flex items-center justify-between"><Brand /><span className="rounded-full bg-amber-tint px-3 py-1 text-[12px] font-bold text-amber-ink">Demo · simulated test</span></div>

        {screen !== "intro" && screen !== "reward" && (
          <div className="flex items-center justify-between rounded-2xl bg-white px-4 py-2.5 text-[13px] shadow-card" aria-live="polite">
            <span className="num font-semibold">{secs}s</span>
            <span className="text-mute">{screen === "match" ? "Your match" : screen === "test" ? `Step ${Math.min(step + 1, 3)} of 3` : "Feedback"}</span>
            <span className="num rounded-full bg-amber-tint px-2.5 py-0.5 font-bold text-amber-ink">{crEur(stepCredits)}</span>
          </div>
        )}

        {screen === "intro" && (
          <section className="flex flex-col gap-5 rounded-[22px] bg-white p-6 shadow-card">
            <h1 className="m-0 text-[30px] font-extrabold leading-[1.1] tracking-[-0.02em]">Get paid to shape products before they launch.</h1>
            <p className="m-0 text-[15px] text-ink-2">Try a real app for a few minutes, tell founders what got in your way, and earn credits for every step and for useful feedback. <b>1 credit = €0.10</b>, paid by the founder directly.</p>
            <div>
              <div className="mb-2 text-[14px] font-semibold">What do you do? <span className="font-normal text-mute">(one tap)</span></div>
              <div role="group" aria-label="Your role" className="flex flex-wrap gap-2">
                {ROLES.map((r) => <button key={r} type="button" aria-pressed={role === r} onClick={() => setRole(r)} className={`min-h-11 rounded-full border px-4 text-[14px] font-semibold ${role === r ? "border-ink bg-ink text-white" : "border-line bg-white"}`}>{r}</button>)}
              </div>
            </div>
            <button type="button" disabled={!role} onClick={start} className="h-12 rounded-full bg-ink text-[15px] font-bold text-white disabled:opacity-40">Start a 30-second test</button>
          </section>
        )}

        {screen === "match" && (
          <section className="flex flex-col gap-4 rounded-[22px] bg-white p-6 shadow-card">
            <div className="text-[12.5px] font-bold uppercase tracking-wide text-cobalt">Matched to you</div>
            <h2 className="m-0 text-[24px] font-extrabold tracking-tight">Folio</h2>
            <p className="m-0 text-[14px] text-ink-2">Invoicing for freelancers who work with clients abroad.</p>
            <div className="rounded-xl bg-cobalt-tint p-3 text-[13.5px]"><b>Why you:</b> you're a {role.toLowerCase()} and freelancers like you send invoices across borders. The founder wants to see where that gets confusing.</div>
            <div className="grid grid-cols-3 gap-2 text-center">
              {[["3", "steps"], ["~30s", "in this demo"], ["up to 60", "credits (€6.00)"]].map(([a, b]) => <div key={b} className="rounded-xl bg-subtle p-2.5"><div className="num text-[18px] font-extrabold">{a}</div><div className="text-[11.5px] text-mute">{b}</div></div>)}
            </div>
            <button type="button" onClick={() => setScreen("test")} className="h-12 rounded-full bg-ink text-[15px] font-bold text-white">Accept and start</button>
          </section>
        )}

        {screen === "test" && (
          <section className="flex flex-col gap-3">
            <ol className="m-0 flex list-none gap-2 p-0" aria-label="Steps">
              {STEPS.map((s, i) => (
                <li key={s.label} className={`flex-1 rounded-xl px-2 py-1.5 text-center text-[12px] font-semibold ${i < step ? "bg-green-tint text-green-ink" : i === step ? "bg-ink text-white" : "bg-white text-mute"}`}>{i < step ? `✓ +${s.credits}` : s.label}</li>
              ))}
            </ol>
            <p role="status" className="m-0 text-center text-[14px] font-semibold text-cobalt">{step < 3 ? STEPS[step].hint : "All steps done"}</p>
            {/* The mock product the tester is "using" */}
            <div className="overflow-hidden rounded-[18px] border border-line bg-white shadow-card" aria-label="Folio (mock product)">
              <div className="flex items-center gap-2 border-b border-line bg-subtle px-3 py-2 text-[12px] text-mute"><span className="size-2 rounded-full bg-rose" /><span className="size-2 rounded-full bg-amber" /><span className="size-2 rounded-full bg-green" /><span className="mx-auto">folio.app</span></div>
              <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 p-5 text-center">
                {step === 0 && (<><div className="text-[20px] font-extrabold">Invoices that get paid</div><div className="text-[13px] text-mute">Free for 14 days. No credit card.</div>
                  <div className="w-full max-w-[220px]"><Pulse><button type="button" onClick={next} className="relative h-11 w-full rounded-full bg-cobalt text-[14px] font-bold text-white">Sign up free</button></Pulse></div></>)}
                {step === 1 && (<><div className="text-[16px] font-bold">Welcome back</div><div className="text-[13px] text-mute">No invoices yet</div>
                  <div className="w-full max-w-[220px]"><Pulse><button type="button" onClick={next} className="relative h-11 w-full rounded-full bg-cobalt text-[14px] font-bold text-white">New invoice</button></Pulse></div></>)}
                {step === 2 && (<div className="flex w-full max-w-[280px] flex-col gap-2 text-left text-[13px]">
                  <div className="text-[15px] font-bold">Invoice #001</div>
                  <div className="flex justify-between rounded-lg bg-subtle px-3 py-2"><span>Client</span><b>Acme Berlin GmbH</b></div>
                  <div className="flex justify-between rounded-lg bg-subtle px-3 py-2"><span>Amount</span><b>$100.00 USD</b></div>
                  <Pulse><button type="button" onClick={next} className="relative mt-1 h-11 w-full rounded-full bg-cobalt text-[14px] font-bold text-white">Send invoice</button></Pulse></div>)}
                {step === 3 && (<><div className="text-[34px]" aria-hidden>✅</div><div className="text-[16px] font-bold">Invoice sent</div><div className="text-[13px] text-mute">Fee: $3.40 (shown after sending)</div>
                  <div className="w-full max-w-[220px]"><button type="button" onClick={() => setScreen("feedback")} className="h-11 w-full rounded-full bg-ink text-[14px] font-bold text-white">Done, give feedback</button></div></>)}
              </div>
            </div>
          </section>
        )}

        {screen === "feedback" && (
          <section className="flex flex-col gap-4 rounded-[22px] bg-white p-6 shadow-card">
            <h2 className="m-0 text-[22px] font-extrabold tracking-tight">What got in your way?</h2>
            <p className="m-0 text-[14px] text-mute">One tap is enough. Specific feedback earns bonus credits.</p>
            <div role="radiogroup" aria-label="Feedback" className="flex flex-col gap-2">
              {FEEDBACK.map((f) => <button key={f.id} type="button" role="radio" aria-checked={fb === f.id} onClick={() => setFb(f.id)} className={`min-h-12 rounded-2xl border px-4 py-2 text-left text-[14.5px] font-semibold ${fb === f.id ? "border-ink bg-ink text-white" : "border-line bg-white"}`}>{f.label}</button>)}
            </div>
            <label className="flex flex-col gap-1 text-[13px] font-medium">Add a detail (optional, helps your score)
              <input value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} placeholder="e.g. I'd show the total before I press send" className="h-11 rounded-xl border border-line px-3 text-[14px] font-normal" />
            </label>
            <button type="button" disabled={!fb} onClick={finish} className="h-12 rounded-full bg-ink text-[15px] font-bold text-white disabled:opacity-40">Submit feedback</button>
          </section>
        )}

        {screen === "reward" && (
          <section className="flex flex-col gap-4 rounded-[22px] bg-white p-6 text-center shadow-card">
            <div className="text-[13px] font-bold uppercase tracking-wide text-green-ink">Test complete · {final}s</div>
            <div><div className="num text-[44px] font-extrabold leading-none text-amber-ink">{total} credits</div><div className="mt-1 text-[16px] font-semibold">= €{(total / 10).toFixed(2)} from the founder</div></div>
            <ul className="m-0 list-none divide-y divide-line rounded-2xl bg-subtle p-0 text-left text-[14px]">
              {STEPS.map((s) => <li key={s.label} className="flex justify-between px-4 py-2.5"><span>✓ {s.label}</span><b className="num">+{s.credits}</b></li>)}
              <li className="flex justify-between px-4 py-2.5"><span>Feedback bonus <span className="text-mute">(simulated AI score {score.toFixed(1)}/10)</span></span><b className="num">+{bonus}</b></li>
            </ul>
            <p className="m-0 text-[13.5px] text-ink-2"><b>Status: pending founder review.</b> Alpha never holds money: once approved, the founder pays you directly (cash or perks) and marks it paid.</p>
            <div className="rounded-xl bg-cobalt-tint p-3 text-left text-[13.5px]"><b>What the founder gets:</b> a real user, {role ? `a ${role.toLowerCase()}, ` : ""}who found the moment people get stuck: <i>{chosen ? chosen.label[0].toLowerCase() + chosen.label.slice(1) : ""}</i>.</div>
            <Link href="/join?src=demo" className="flex h-12 items-center justify-center rounded-full bg-ink text-[15px] font-bold text-white no-underline">Join for real</Link>
            <button type="button" onClick={reset} className="text-[13.5px] font-semibold text-mute hover:text-ink">Run the demo again</button>
          </section>
        )}
      </div>
    </div>
  );
}
