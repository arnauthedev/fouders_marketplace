"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Label, TextArea, TextField, Description } from "@heroui/react";
import { Brand } from "@/components/brand";
import { TOOLS, CATEGORIES, FORMATS, SENIORITY } from "@/lib/onboarding-options";

type Step = "profile" | "confirm" | "tools" | "prefs" | "consent" | "sample";
export type WizardState = {
  step: Step; name: string; linkedin_url: string; role: string; company: string; seniority: string; skills: string[]; domain_focus: string;
  extraction: string; tools: string[]; pain_points: string[]; categories: string[]; hours_per_week: number; formats: string[]; timezone: string;
};
const ORDER: Step[] = ["profile", "confirm", "tools", "prefs", "consent", "sample"];
const TITLES: Record<Step, string> = { profile: "Your profile", confirm: "Confirm", tools: "Tools and pain points", prefs: "Testing preferences", consent: "Consent and rewards", sample: "Sample task" };

function Chips({ label, options, value, onChange, allowCustom = false }: { label: string; options: { id: string; label: string }[]; value: string[]; onChange: (v: string[]) => void; allowCustom?: boolean }) {
  const [custom, setCustom] = useState("");
  const all = [...options, ...value.filter((v) => !options.some((o) => o.id === v)).map((v) => ({ id: v, label: v }))];
  const add = () => {
    const c = custom.trim().slice(0, 40);
    if (c && !value.includes(c)) onChange([...value, c]);
    setCustom("");
  };
  return (
    <div className="flex flex-col gap-2">
      <div role="group" aria-label={label} className="flex flex-wrap gap-2">
        {all.map((o) => {
          const on = value.includes(o.id);
          return (
            <button key={o.id} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== o.id) : [...value, o.id])}
              className={`min-h-10 rounded-full border px-3.5 text-[13.5px] font-semibold transition-colors ${on ? "border-ink bg-ink text-white" : "border-line bg-white text-ink hover:border-faint"}`}>
              {o.label}
            </button>
          );
        })}
      </div>
      {allowCustom && (
        <div className="flex gap-2">
          <input value={custom} onChange={(e) => setCustom(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} aria-label={`Add another: ${label}`} placeholder="Add another" maxLength={40}
            className="h-10 flex-1 rounded-xl border border-line px-3 text-[14px]" />
          <Button variant="secondary" onPress={add}>Add</Button>
        </div>
      )}
    </div>
  );
}

function Field({ label, value, onChange, placeholder, description, autoComplete }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; description?: string; autoComplete?: string }) {
  return (
    <TextField value={value} onChange={onChange} className="w-full">
      <Label>{label}</Label>
      <Input placeholder={placeholder} autoComplete={autoComplete ?? "off"} />
      {description && <Description>{description}</Description>}
    </TextField>
  );
}

/** A small stand-in for a product screen: the founder's product used for the sample task. */
function SampleShot() {
  return (
    <svg viewBox="0 0 560 330" role="img" aria-label="Screenshot of Noteflow's sign-up screen: email field, a password field, a 'Create account' button and a link 'Skip for now'" className="w-full rounded-xl border border-line bg-white">
      <rect width="560" height="40" fill="#f4f4f5" /><circle cx="20" cy="20" r="5" fill="#e5484d" /><circle cx="38" cy="20" r="5" fill="#f5a524" /><circle cx="56" cy="20" r="5" fill="#12b76a" />
      <text x="280" y="25" textAnchor="middle" fontSize="12" fill="#71717a">noteflow.app/start</text>
      <text x="280" y="86" textAnchor="middle" fontSize="22" fontWeight="800" fill="#18181b">Start taking smarter notes</text>
      <text x="280" y="108" textAnchor="middle" fontSize="12" fill="#71717a">Free for 14 days. No credit card.</text>
      <rect x="150" y="128" width="260" height="36" rx="8" fill="#fff" stroke="#e4e4e7" /><text x="162" y="151" fontSize="12" fill="#a1a1aa">Work email</text>
      <rect x="150" y="174" width="260" height="36" rx="8" fill="#fff" stroke="#e4e4e7" /><text x="162" y="197" fontSize="12" fill="#a1a1aa">Password (12+ characters, 1 symbol)</text>
      <rect x="150" y="224" width="260" height="38" rx="19" fill="#2d5bff" /><text x="280" y="248" textAnchor="middle" fontSize="13" fontWeight="700" fill="#fff">Create account</text>
      <text x="280" y="288" textAnchor="middle" fontSize="11" fill="#a1a1aa">Skip for now</text>
    </svg>
  );
}

export function Wizard({ initial, email, invite }: { initial: WizardState; email: string; invite: { product: string; summary: string; domain: string } | null }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [step, setStep] = useState<Step>(initial.step);
  const [busy, setBusy] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [consent, setConsent] = useState({ recording: false, confidentiality: false, data_sharing: false, rewards: false });
  const [timezone] = useState(() => initial.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  const [tz, setTz] = useState(timezone);
  const [pain, setPain] = useState<[string, string]>([initial.pain_points[0] ?? "", initial.pain_points[1] ?? ""]);
  const [sample, setSample] = useState("");
  const set = <K extends keyof WizardState>(k: K, val: WizardState[K]) => setV((p) => ({ ...p, [k]: val }));
  const idx = ORDER.indexOf(step);

  async function extract() {
    setExtracting(true);
    setNote(null);
    try {
      const r = await fetch("/api/onboarding/extract", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ linkedin_url: v.linkedin_url }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok) {
        setV((p) => ({ ...p, role: j.role || p.role, company: j.company || p.company, seniority: j.seniority || p.seniority, skills: j.skills?.length ? j.skills : p.skills, name: p.name || j.name || "" }));
        setNote("We filled in what we could find. Please check every field and fix anything that is off.");
      } else {
        setNote(j.error ?? "We couldn't read that profile. No problem: fill in the fields yourself.");
      }
    } catch {
      setNote("We couldn't read that profile. No problem: fill in the fields yourself.");
    }
    setExtracting(false);
  }

  async function submit(data: unknown) {
    setBusy(true);
    setErrors([]);
    try {
      const r = await fetch("/api/onboarding/step", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ step, data }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        const issues = (j.issues ?? []) as { message: string; path?: (string | number)[] }[];
        setErrors(issues.length ? issues.map((i) => i.message) : [j.error ?? "Could not save. Please try again."]);
      } else if (j.redirect) {
        router.push(j.redirect);
        return;
      } else if (j.next) {
        setStep(j.next);
        window.scrollTo({ top: 0 });
      }
    } catch {
      setErrors(["No connection. Your answers are still here, try again."]);
    }
    setBusy(false);
  }

  const go = () => {
    if (step === "profile") return submit({ linkedin_url: v.linkedin_url, name: v.name, role: v.role, company: v.company, seniority: v.seniority, skills: v.skills });
    if (step === "confirm") return submit({ role: v.role, domain_focus: v.domain_focus });
    if (step === "tools") return submit({ tools: v.tools, pain_points: pain.map((s) => s.trim()).filter(Boolean) });
    if (step === "prefs") return submit({ categories: v.categories, hours_per_week: v.hours_per_week, formats: v.formats, timezone: tz });
    if (step === "consent") return submit(consent);
    return submit({ response: sample });
  };

  return (
    <div className="min-h-dvh bg-page px-4 pb-16 pt-5">
      <div className="mx-auto flex max-w-[560px] flex-col gap-4">
        <Brand />
        <div>
          <div className="flex items-center gap-3">
            <div role="progressbar" aria-valuemin={1} aria-valuemax={ORDER.length} aria-valuenow={idx + 1} aria-label="Progress" className="h-1.5 flex-1 overflow-hidden rounded-full bg-white shadow-[0_0_0_1px_rgba(24,24,27,0.06)]">
              <div className="h-full rounded-full bg-ink transition-all" style={{ width: `${((idx + 1) / ORDER.length) * 100}%` }} />
            </div>
            <span className="num text-[12.5px] font-semibold text-mute">{idx + 1} of {ORDER.length}</span>
          </div>
          <div className="mt-1 text-[12.5px] text-mute">{TITLES[step]} · signed in as {email}</div>
        </div>

        {invite && (
          <div className="rounded-xl bg-cobalt-tint px-4 py-3 text-[13.5px]">
            <b>Invited to test {invite.product}.</b> {invite.summary} We've pre-filled what we found about you and skipped the questions the founder already answered.
          </div>
        )}
        <section className="flex flex-col gap-5 rounded-[18px] bg-white p-5 shadow-card sm:p-6">
          {step === "profile" && (
            <>
              <div>
                <h1 className="m-0 text-[24px] font-extrabold tracking-[-0.02em]">Tell us about your work</h1>
                <p className="m-0 mt-1 text-[14px] text-mute">Founders look for people in specific roles. Paste your LinkedIn profile link and we fill in what we can, or type it yourself.</p>
              </div>
              <div className="flex flex-col gap-2">
                <Field label="LinkedIn profile link (optional)" value={v.linkedin_url} onChange={(x) => set("linkedin_url", x)} placeholder="linkedin.com/in/your-name" />
                <Button variant="secondary" isPending={extracting} isDisabled={!v.linkedin_url.trim()} onPress={extract}>Fill in from my profile</Button>
                {note && <p role="status" className="m-0 text-[13px] text-mute">{note}</p>}
              </div>
              <Field label="Full name" value={v.name} onChange={(x) => set("name", x)} autoComplete="name" />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Current role" value={v.role} onChange={(x) => set("role", x)} placeholder="Product manager" />
                <Field label="Company" value={v.company} onChange={(x) => set("company", x)} placeholder="Acme GmbH" autoComplete="organization" />
              </div>
              <div className="flex flex-col gap-2">
                <span className="text-[14px] font-medium">Seniority</span>
                <Chips label="Seniority" options={SENIORITY.map((s) => ({ id: s, label: s }))} value={v.seniority ? [v.seniority] : []} onChange={(a) => set("seniority", a[a.length - 1] ?? "")} />
              </div>
              <div className="flex flex-col gap-2">
                <span className="text-[14px] font-medium">Skills</span>
                <Chips label="Skills" options={[]} value={v.skills} onChange={(x) => set("skills", x)} allowCustom />
              </div>
            </>
          )}

          {step === "confirm" && (
            <>
              <div>
                <h1 className="m-0 text-[24px] font-extrabold tracking-[-0.02em]">Is this right?</h1>
                <p className="m-0 mt-1 text-[14px] text-mute">This is what founders can match you on.</p>
              </div>
              <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-xl bg-subtle p-4 text-[14px]">
                <dt className="text-mute">Name</dt><dd className="m-0 font-semibold">{v.name}</dd>
                <dt className="text-mute">Company</dt><dd className="m-0 font-semibold">{v.company || "-"}</dd>
                <dt className="text-mute">Seniority</dt><dd className="m-0 font-semibold">{v.seniority || "-"}</dd>
                <dt className="text-mute">Skills</dt><dd className="m-0 font-semibold">{v.skills.join(", ") || "-"}</dd>
              </dl>
              <Field label="Your role" value={v.role} onChange={(x) => set("role", x)} />
              {invite?.domain ? <p className="m-0 text-[14px]"><b>Domain focus:</b> {invite.domain} <span className="text-mute">(from the founder's request)</span></p> : <Field label="Domain focus" value={v.domain_focus} onChange={(x) => set("domain_focus", x)} placeholder="e.g. payments for freelancers, clinical software, developer tooling" description="The area you know best. Optional, but it gets you matched sooner." />}
            </>
          )}

          {step === "tools" && (
            <>
              <div>
                <h1 className="m-0 text-[24px] font-extrabold tracking-[-0.02em]">What do you use every day?</h1>
                <p className="m-0 mt-1 text-[14px] text-mute">Pick your daily tools, or add your own.</p>
              </div>
              <Chips label="Daily tools" options={TOOLS.map((t) => ({ id: t, label: t }))} value={v.tools} onChange={(x) => set("tools", x)} allowCustom />
              <TextField value={pain[0]} onChange={(x) => setPain([x, pain[1]])} className="w-full">
                <Label>What is the most frustrating part of your workflow?</Label>
                <TextArea rows={3} maxLength={600} placeholder="Every Monday I copy numbers from three dashboards into one sheet by hand." />
              </TextField>
              <TextField value={pain[1]} onChange={(x) => setPain([pain[0], x])} className="w-full">
                <Label>Something you work around that a product should solve (optional)</Label>
                <TextArea rows={3} maxLength={600} placeholder="Approvals live in chat threads, so nobody can find who signed off." />
              </TextField>
            </>
          )}

          {step === "prefs" && (
            <>
              <div><h1 className="m-0 text-[24px] font-extrabold tracking-[-0.02em]">How do you want to test?</h1></div>
              <div className="flex flex-col gap-2">
                <span className="text-[14px] font-medium">Product categories you'd like to try</span>
                <Chips label="Categories" options={CATEGORIES.map((c) => ({ id: c, label: c }))} value={v.categories} onChange={(x) => set("categories", x)} />
              </div>
              <div className="flex flex-col gap-2">
                <span className="text-[14px] font-medium">Hours per week</span>
                <div role="group" aria-label="Hours per week" className="flex flex-wrap gap-2">
                  {[1, 2, 5, 10].map((h) => (
                    <button key={h} type="button" aria-pressed={v.hours_per_week === h} onClick={() => set("hours_per_week", h)} className={`min-h-10 rounded-full border px-3.5 text-[13.5px] font-semibold ${v.hours_per_week === h ? "border-ink bg-ink text-white" : "border-line bg-white"}`}>{h === 10 ? "10+ h" : `${h} h`}</button>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <span className="text-[14px] font-medium">Test formats</span>
                <Chips label="Formats" options={FORMATS} value={v.formats} onChange={(x) => set("formats", x)} />
              </div>
              <TextField value={tz} onChange={setTz} className="w-full">
                <Label>Time zone</Label>
                <Input list="tz-list" placeholder="Europe/Berlin" autoComplete="off" />
                <Description>We guessed this from your browser. Change it if it's wrong.</Description>
              </TextField>
              <datalist id="tz-list">{(Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf("timeZone").map((z) => <option key={z} value={z} />)}</datalist>
            </>
          )}

          {step === "consent" && (
            <>
              <div>
                <h1 className="m-0 text-[24px] font-extrabold tracking-[-0.02em]">Recording, privacy and rewards</h1>
                <p className="m-0 mt-1 text-[14px] text-mute">Please read this. We only record when you say so, and each test asks again.</p>
              </div>
              <div className="rounded-xl bg-subtle p-4 text-[13.5px] leading-relaxed text-ink-2">
                <p className="m-0"><b>Rewards.</b> Testers earn Alpha credits (1 credit = €0.10) for steps they really complete and for insightful feedback. The amount depends on the founder and the test, and it is not fixed yet. Alpha doesn't hold or pay out money: the founder pays you directly (cash or perks). We only ask for payout details when you earn your first reward.</p>
                <p className="m-0 mt-2"><b>What founders see.</b> Your first name, role, country, your answers and your recorded sessions for their own test. Not your email address or payout details, except a founder who owes you a reward sees what they need to pay you.</p>
              </div>
              {([
                ["recording", "I agree that my screen and voice may be recorded during tests I choose to join."],
                ["confidentiality", "I will keep unreleased products and what I see in tests confidential."],
                ["data_sharing", "I agree that the founder of a test I join can see my profile summary, answers and recordings for that test."],
                ["rewards", "I understand the reward amount isn't fixed yet and that founders pay me directly, not Alpha."],
              ] as const).map(([k, label]) => (
                <label key={k} className="flex items-start gap-3 text-[14px]">
                  <input type="checkbox" checked={consent[k]} onChange={(e) => setConsent({ ...consent, [k]: e.target.checked })} className="mt-1 size-5 accent-[#2d5bff]" />
                  <span>{label}</span>
                </label>
              ))}
            </>
          )}

          {step === "sample" && (
            <>
              <div>
                <h1 className="m-0 text-[24px] font-extrabold tracking-[-0.02em]">One quick sample task</h1>
                <p className="m-0 mt-1 text-[14px] text-mute">Look at this sign-up screen and spend about 3 minutes writing honest feedback: what would stop you, confuse you or make you leave? We only use it to learn how you give feedback. A weak answer won't block you.</p>
              </div>
              <SampleShot />
              <TextField value={sample} onChange={setSample} className="w-full">
                <Label>Your feedback</Label>
                <TextArea rows={7} maxLength={4000} placeholder="Be specific: what you saw, what you expected, what you would change." />
                <Description>{sample.trim().length} characters, at least 40</Description>
              </TextField>
            </>
          )}

          {errors.length > 0 && (
            <div role="alert" className="rounded-xl bg-rose-tint px-3 py-2 text-[13px] text-rose-ink">
              {errors.map((e) => <div key={e}>{e}</div>)}
            </div>
          )}
          <div className="flex gap-2">
            {idx > 0 && <Button variant="secondary" onPress={() => { setErrors([]); setStep(ORDER[idx - 1]); }}>Back</Button>}
            <Button fullWidth size="lg" isPending={busy} onPress={go}>{step === "sample" ? "Finish" : "Continue"}</Button>
          </div>
        </section>
      </div>
    </div>
  );
}
