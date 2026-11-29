"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Label, ListBox, Select, TextArea, TextField, Description } from "@heroui/react";
import { SKILLS, INTERESTS, DEVICES, LANGUAGES, COUNTRIES, CASH_METHODS, PERK_METHODS } from "@/lib/tester-options";
import { eur } from "@/lib/credits";

export type ProfileValues = {
  name: string;
  skills: string[];
  interests: string[];
  devices: string[];
  languages: string[];
  country: string;
  city: string;
  hours_per_week: number;
  bio: string;
  payout: {
    paypal: string;
    revolut: string;
    iban: string;
    perk_email: string;
    shipping: { name: string; line1: string; line2: string; postcode: string; city: string; country: string };
  };
  payout_pref: { cash: string; perk: string };
};

const STEPS = ["About you", "Skills & devices", "Payouts", "Phone check"] as const;

function Toggles({ label, options, value, onChange }: { label: string; options: { id: string; label: string }[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = value.includes(o.id);
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== o.id) : [...value, o.id])}
            className={`min-h-10 rounded-full border px-3.5 text-[13.5px] font-semibold transition-colors ${on ? "border-ink bg-ink text-white" : "border-line bg-white text-ink hover:border-faint"}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function Field({ label, value, onChange, placeholder, description, type = "text", autoComplete }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; description?: string; type?: string; autoComplete?: string }) {
  return (
    <TextField value={value} onChange={onChange} type={type} className="w-full">
      <Label>{label}</Label>
      <Input placeholder={placeholder} autoComplete={autoComplete ?? "off"} />
      {description && <Description>{description}</Description>}
    </TextField>
  );
}

function Pick({ label, value, onChange, options, placeholder }: { label: string; value: string; onChange: (v: string) => void; options: { id: string; label: string }[]; placeholder?: string }) {
  return (
    <Select selectedKey={value || null} onSelectionChange={(k) => onChange(k ? String(k) : "")} placeholder={placeholder} className="w-full">
      <Label>{label}</Label>
      <Select.Trigger>
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover>
        <ListBox>
          {options.map((o) => (
            <ListBox.Item key={o.id} id={o.id} textValue={o.label}>
              {o.label}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}

export function OnboardForm({ initial, isNew, phoneVerified }: { initial: ProfileValues; isNew: boolean; phoneVerified: boolean }) {
  const [v, setV] = useState(initial);
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [matches, setMatches] = useState<{ count: number; maxCredits: number } | null>(null);
  const router = useRouter();
  const set = <K extends keyof ProfileValues>(k: K, val: ProfileValues[K]) => setV((p) => ({ ...p, [k]: val }));
  const setPay = (k: keyof Omit<ProfileValues["payout"], "shipping">, val: string) => setV((p) => ({ ...p, payout: { ...p.payout, [k]: val } }));
  const setShip = (k: keyof ProfileValues["payout"]["shipping"], val: string) => setV((p) => ({ ...p, payout: { ...p.payout, shipping: { ...p.payout.shipping, [k]: val } } }));

  async function save(): Promise<boolean> {
    setSaving(true);
    setError(null);
    const r = await fetch("/api/tester/profile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(v) });
    const j = await r.json().catch(() => ({}));
    setSaving(false);
    if (!r.ok) {
      const issue = j.issues?.[0];
      setError(issue ? `${issue.path?.join(" › ")}: ${issue.message}` : (j.error ?? "Could not save"));
      return false;
    }
    return true;
  }

  async function next() {
    if (step === 0 && !v.name.trim()) return setError("Add your name");
    if (!(await save())) return;
    if (step === 1) {
      fetch("/api/tester/matches").then((r) => r.json()).then((j) => setMatches({ count: j.count ?? 0, maxCredits: j.maxCredits ?? 0 })).catch(() => {});
    }
    if (step < STEPS.length - 1) {
      setStep(step + 1);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    else {
      router.push("/t/discover");
      router.refresh();
    }
  }

  const pct = ((step + 1) / STEPS.length) * 100;
  return (
    <div className="mx-auto flex max-w-[640px] flex-col gap-5">
      <div className="flex items-center gap-3">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white shadow-[0_0_0_1px_rgba(24,24,27,0.06)]">
          <div className="h-full rounded-full bg-ink transition-all" style={{ width: `${pct}%` }} />
        </div>
        <span className="num text-[12.5px] font-semibold text-mute">{step + 1} of {STEPS.length}</span>
      </div>
      <nav aria-label="Profile sections" className="flex flex-wrap gap-1.5">
        {STEPS.map((s, i) => (
          <button key={s} type="button" aria-current={i === step ? "step" : undefined} onClick={() => setStep(i)} className={`h-8 rounded-full px-3 text-[12.5px] font-semibold ${i === step ? "bg-ink text-white" : "bg-white text-ink-2 shadow-[0_0_0_1px_rgba(24,24,27,0.08)]"}`}>
            {s}
          </button>
        ))}
      </nav>

      <section className="flex flex-col gap-5 rounded-[18px] bg-white p-5 shadow-card sm:p-6">
        {step === 0 && (
          <>
            <div>
              <h1 className="m-0 text-[26px] font-extrabold tracking-[-0.02em]">{isNew ? "Welcome to Alpha" : "About you"}</h1>
              <p className="m-0 mt-1 text-[14px] text-mute">Founders see your first name, country and skills. Never your email or payout details unless they owe you.</p>
            </div>
            <Field label="Name" value={v.name} onChange={(x) => set("name", x)} placeholder="Your name" autoComplete="name" />
            <div className="grid gap-4 sm:grid-cols-2">
              <Pick label="Country" value={v.country} onChange={(x) => set("country", x)} options={COUNTRIES} placeholder="Choose a country" />
              <Field label="City" value={v.city} onChange={(x) => set("city", x)} placeholder="Berlin" autoComplete="address-level2" />
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-[14px] font-medium">Languages you can test in</span>
              <Toggles label="Languages" options={LANGUAGES} value={v.languages} onChange={(x) => set("languages", x)} />
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-[14px] font-medium">Time for testing</span>
              <div role="group" aria-label="Hours per week" className="flex flex-wrap gap-2">
                {[1, 2, 5, 10].map((h) => (
                  <button key={h} type="button" aria-pressed={v.hours_per_week === h} onClick={() => set("hours_per_week", h)} className={`min-h-10 rounded-full border px-3.5 text-[13.5px] font-semibold ${v.hours_per_week === h ? "border-ink bg-ink text-white" : "border-line bg-white"}`}>
                    {h === 10 ? "10+ h" : `${h} h`} a week
                  </button>
                ))}
              </div>
            </div>
            <TextField value={v.bio} onChange={(x) => set("bio", x)} className="w-full">
              <Label>A line about you (optional)</Label>
              <TextArea rows={3} placeholder="Medical student, I use study apps every day and notice small UI details." maxLength={400} />
              <Description>Helps the matching explain why a test fits you.</Description>
            </TextField>
          </>
        )}

        {step === 1 && (
          <>
            <div>
              <h1 className="m-0 text-[26px] font-extrabold tracking-[-0.02em]">What are you good at?</h1>
              <p className="m-0 mt-1 text-[14px] text-mute">We match you to tests where your eye earns the most.</p>
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-[14px] font-medium">Skills</span>
              <Toggles label="Skills" options={SKILLS.map((s) => ({ id: s, label: s }))} value={v.skills} onChange={(x) => set("skills", x)} />
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-[14px] font-medium">Interests</span>
              <Toggles label="Interests" options={INTERESTS.map((s) => ({ id: s, label: s }))} value={v.interests} onChange={(x) => set("interests", x)} />
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-[14px] font-medium">Where you test</span>
              <Toggles label="Devices" options={DEVICES} value={v.devices} onChange={(x) => set("devices", x)} />
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div>
              <h1 className="m-0 text-[26px] font-extrabold tracking-[-0.02em]">How founders pay you</h1>
              <p className="m-0 mt-1 text-[14px] text-mute">
                Alpha never holds money. Founders pay you directly and mark it paid. Only a founder who owes you a reward sees these details, and they are stored encrypted. Never enter card numbers.
              </p>
            </div>
            {matches && (
              <div className="flex items-center gap-3 rounded-[14px] bg-cobalt-tint px-4 py-3">
                <span className="num text-[28px] font-extrabold text-cobalt">{matches.count}</span>
                <div className="text-[13.5px]">
                  <div className="font-semibold">test{matches.count === 1 ? "" : "s"} match you right now</div>
                  {matches.maxCredits > 0 && <div className="num text-amber-ink">Worth up to {eur(matches.maxCredits)} together</div>}
                </div>
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="PayPal (email or handle)" value={v.payout.paypal} onChange={(x) => setPay("paypal", x)} placeholder="you@example.com" />
              <Field label="Revolut handle" value={v.payout.revolut} onChange={(x) => setPay("revolut", x)} placeholder="@yourname" />
            </div>
            <Field label="IBAN" value={v.payout.iban} onChange={(x) => setPay("iban", x)} placeholder="DE89 3704 0044 0532 0130 00" description="Only for founders who pay by bank transfer." />
            <Field label="Email for perk codes" type="email" value={v.payout.perk_email} onChange={(x) => setPay("perk_email", x)} placeholder="you@example.com" />
            <details className="rounded-[14px] bg-subtle px-4 py-3">
              <summary className="cursor-pointer text-[14px] font-semibold">Shipping address for merch (optional)</summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field label="Full name" value={v.payout.shipping.name} onChange={(x) => setShip("name", x)} autoComplete="shipping name" />
                <Field label="Street and number" value={v.payout.shipping.line1} onChange={(x) => setShip("line1", x)} autoComplete="shipping address-line1" />
                <Field label="Address line 2" value={v.payout.shipping.line2} onChange={(x) => setShip("line2", x)} autoComplete="shipping address-line2" />
                <Field label="Postcode" value={v.payout.shipping.postcode} onChange={(x) => setShip("postcode", x)} autoComplete="shipping postal-code" />
                <Field label="City" value={v.payout.shipping.city} onChange={(x) => setShip("city", x)} autoComplete="shipping address-level2" />
                <Field label="Country" value={v.payout.shipping.country} onChange={(x) => setShip("country", x)} autoComplete="shipping country-name" />
              </div>
            </details>
            <div className="grid gap-4 sm:grid-cols-2">
              <Pick label="Preferred for cash rewards" value={v.payout_pref.cash} onChange={(x) => set("payout_pref", { ...v.payout_pref, cash: x })} options={CASH_METHODS} />
              <Pick label="Preferred for perks" value={v.payout_pref.perk} onChange={(x) => set("payout_pref", { ...v.payout_pref, perk: x })} options={PERK_METHODS} />
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <div>
              <h1 className="m-0 text-[26px] font-extrabold tracking-[-0.02em]">Verify your phone</h1>
              <p className="m-0 mt-1 text-[14px] text-mute">One person, one account, fair pay for everyone.</p>
            </div>
            <div className="rounded-[14px] border border-dashed border-line bg-subtle px-4 py-4 text-[14px]">
              {phoneVerified ? (
                <span className="font-semibold text-green-ink">Your phone is verified.</span>
              ) : (
                <>
                  <div className="font-semibold">Coming soon</div>
                  <div className="mt-1 text-mute">Phone verification by SMS code arrives shortly. You can start testing now; we will ask you once before your first payout.</div>
                </>
              )}
            </div>
          </>
        )}

        {error && (
          <p role="alert" className="m-0 rounded-xl bg-rose-tint px-3 py-2 text-[13px] text-rose-ink">
            {error}
          </p>
        )}
        <div className="flex flex-col gap-2">
          <Button fullWidth size="lg" isPending={saving} onPress={next}>
            {step < STEPS.length - 1 ? "Continue" : isNew ? "Find tests" : "Save and go to Discover"}
          </Button>
          {step === 1 && <div className="text-center text-[12.5px] text-mute">Next: how founders pay you.</div>}
        </div>
      </section>
    </div>
  );
}
