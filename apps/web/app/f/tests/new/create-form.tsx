"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Label, TextArea, TextField, Description, Spinner } from "@heroui/react";
import { crEur, eur, maxPerTester } from "@/lib/credits";
import { honestyRules } from "@/lib/honesty";

type Verification = "recording" | "sdk";
type Step = { label: string; description: string; credits: number; verification: Verification; sdk_event: string; day_offset: number };
type JoinKind = "web" | "testflight" | "play" | "download";
type Filters = { general: boolean; devices: string[]; languages: string[]; countries: string[]; skills: string[] };

export type CreateInitial = {
  retest_of?: string | null;
  url: string; title: string; product_name: string; summary: string; tester_profile: string; learning_goals: string[];
  category: string; platform: "web" | "ios" | "android" | "desktop"; join_options: { kind: JoinKind; url: string }[];
  target_filters: Partial<Filters>; spots: number; feedback_pool: number; first_finder_bonus: number;
  reward_type: "cash" | "perk" | "choice"; perk_description: string; perk_value_eur: number; est_minutes: number; days: number; steps: Step[];
};

type DraftMeta = { summary: string; research_note: string; competitors: string[]; sources: { title: string; url: string }[]; read_pages: number; took_ms: number };

const DEVICES = [["desktop", "Desktop"], ["mac", "Mac"], ["windows", "Windows"], ["iphone", "iPhone"], ["android", "Android"], ["ipad", "iPad"]] as const;
const LANGS = [["en", "English"], ["de", "German"], ["fr", "French"], ["es", "Spanish"], ["pt", "Portuguese"]] as const;
const SKILLS = ["finds bugs", "design eye", "copywriting", "accessibility", "power user", "first-time user", "developer", "student", "business user"];
const JOIN_LABEL: Record<JoinKind, string> = { web: "Web link", testflight: "TestFlight", play: "Google Play", download: "Download" };
const PRESETS = [
  { factor: 0.6, note: "fills slowly" },
  { factor: 1, note: "recommended" },
  { factor: 1.5, note: "fastest, best testers" },
];

function Pill({ on, onPress, children, label }: { on: boolean; onPress: () => void; children: React.ReactNode; label?: string }) {
  return (
    <Button size="sm" variant={on ? "primary" : "outline"} aria-pressed={on} aria-label={label} onPress={onPress} className="rounded-full">
      {children}
    </Button>
  );
}
const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
const snake = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").replace(/^(\d)/, "s_$1").slice(0, 40) || "step";

export function CreateForm({ initial }: { initial: CreateInitial | null }) {
  const router = useRouter();
  const [url, setUrl] = useState(initial?.url ?? "");
  const [note, setNote] = useState("");
  const [drafting, setDrafting] = useState(false);
  const [draftErr, setDraftErr] = useState("");
  const [meta, setMeta] = useState<DraftMeta | null>(null);
  const [hasDraft, setHasDraft] = useState(!!initial);

  const [title, setTitle] = useState(initial?.title ?? "");
  const [productName, setProductName] = useState(initial?.product_name ?? "");
  const [summary, setSummary] = useState(initial?.summary ?? "");
  const [testerProfile, setTesterProfile] = useState(initial?.tester_profile ?? "");
  const [goals, setGoals] = useState<string[]>(initial?.learning_goals ?? []);
  const [category, setCategory] = useState(initial?.category ?? "general");
  const [platform, setPlatform] = useState<CreateInitial["platform"]>(initial?.platform ?? "web");
  const [steps, setSteps] = useState<Step[]>(initial?.steps ?? []);
  const [feedbackPool, setFeedbackPool] = useState(initial?.feedback_pool ?? 20);
  const [firstFinder, setFirstFinder] = useState(initial?.first_finder_bonus ?? 8);
  const [base, setBase] = useState<{ steps: number[]; fb: number; ff: number } | null>(
    initial ? { steps: initial.steps.map((s) => s.credits), fb: initial.feedback_pool, ff: initial.first_finder_bonus } : null,
  );
  const [preset, setPreset] = useState<number | null>(initial ? 1 : null);
  const [spots, setSpots] = useState(initial?.spots ?? 10);
  const [rewardType, setRewardType] = useState<CreateInitial["reward_type"]>(initial?.reward_type ?? "cash");
  const [perkDescription, setPerkDescription] = useState(initial?.perk_description ?? "");
  const [perkValue, setPerkValue] = useState(initial?.perk_value_eur ?? 0);
  const [filters, setFilters] = useState<Filters>({ general: false, devices: [], languages: [], countries: [], skills: [], ...(initial?.target_filters ?? {}) });
  const [countriesText, setCountriesText] = useState((initial?.target_filters?.countries ?? []).join(", "));
  const [joins, setJoins] = useState<{ kind: JoinKind; url: string }[]>(initial?.join_options?.length ? initial.join_options : []);
  const [estMinutes, setEstMinutes] = useState(initial?.est_minutes ?? 20);
  const [days, setDays] = useState(initial?.days ?? 1);
  const [cover, setCover] = useState<string | null>(null);
  const [audience, setAudience] = useState<{ n: number; avgInsight: number | null } | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [serverProblems, setServerProblems] = useState<string[]>([]);
  const [publishErr, setPublishErr] = useState("");

  async function runDraft() {
    setDrafting(true);
    setDraftErr("");
    try {
      const r = await fetch("/api/ai/draft", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url, note }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Draft failed");
      setMeta(d);
      setProductName(d.product_name);
      setTitle((t) => (initial?.retest_of ? t : `${d.product_name}: first test`));
      setSummary(d.summary);
      setTesterProfile(d.tester_profile);
      setGoals(d.learning_goals);
      setCategory(d.category);
      setPlatform(d.platform);
      setSteps(d.steps);
      setFeedbackPool(d.feedback_pool);
      setFirstFinder(d.first_finder_bonus);
      setBase({ steps: d.steps.map((s: Step) => s.credits), fb: d.feedback_pool, ff: d.first_finder_bonus });
      setPreset(1);
      setEstMinutes(d.est_minutes);
      setDays(Math.max(d.days, d.steps.some((s: Step) => s.day_offset > 0) ? 2 : 1));
      setCover(d.cover_image);
      setFilters((f) => ({ ...f, languages: d.languages?.filter((l: string) => LANGS.some(([k]) => k === l)) ?? f.languages, skills: d.skills ?? f.skills }));
      if (!joins.length) setJoins([{ kind: d.platform === "ios" ? "testflight" : d.platform === "android" ? "play" : "web", url }]);
      setHasDraft(true);
    } catch (e) {
      setDraftErr(e instanceof Error ? e.message : "Draft failed");
    } finally {
      setDrafting(false);
    }
  }

  function applyPreset(i: number) {
    if (!base) return;
    const f = PRESETS[i].factor;
    setPreset(i);
    setSteps((ss) => ss.map((s, k) => ({ ...s, credits: Math.max(1, Math.round((base.steps[k] ?? s.credits) * f)) })));
    setFeedbackPool(Math.round(base.fb * f));
    setFirstFinder(Math.round(base.ff * f));
  }
  const editStep = (i: number, patch: Partial<Step>) => {
    setSteps((ss) => ss.map((s, k) => (k === i ? { ...s, ...patch } : s)));
    if (patch.credits !== undefined) setPreset(null);
  };

  const perTester = maxPerTester(steps.map((s) => s.credits), feedbackPool, firstFinder);
  const cap = spots * perTester;
  const expected = Math.round(cap * 0.7);
  const honesty = useMemo(
    () => honestyRules({ steps, est_minutes: estMinutes, days, spots, budget_cap_credits: cap, feedback_pool: feedbackPool, first_finder_bonus: firstFinder, reward_type: rewardType, perk_description: perkDescription, perk_value_eur: perkValue }),
    [steps, estMinutes, days, spots, cap, feedbackPool, firstFinder, rewardType, perkDescription, perkValue],
  );
  const eurPerHour = estMinutes > 0 ? (perTester * 0.1) / (estMinutes / 60) : 0;
  const fillHours = Math.max(1, Math.round((spots * 18) / Math.max(1, eurPerHour)) * (rewardType === "perk" ? 3 : 1));

  // Live count of matching testers on Alpha (real profiles).
  const audTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (audTimer.current) clearTimeout(audTimer.current);
    audTimer.current = setTimeout(async () => {
      const r = await fetch("/api/f/audience", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...filters, countries: filters.countries }) }).catch(() => null);
      if (r?.ok) setAudience(await r.json());
    }, 400);
  }, [filters]);

  async function publish() {
    setPublishing(true);
    setPublishErr("");
    setServerProblems([]);
    try {
      const r = await fetch("/api/f/tests", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: title.trim() || `${productName} test`, product_name: productName.trim() || "My product", product_url: url.trim(), summary, tester_profile: testerProfile,
          learning_goals: goals.filter((g) => g.trim()), research: { note: meta?.research_note ?? "", competitors: meta?.competitors ?? [], sources: meta?.sources?.slice(0, 8) ?? [] },
          category, platform, join_options: joins.filter((j) => j.url.trim()), target_filters: filters, spots, budget_cap_credits: cap, feedback_pool: feedbackPool,
          first_finder_bonus: firstFinder, reward_type: rewardType, perk_description: perkDescription, perk_value_eur: perkValue, est_minutes: estMinutes, days,
          cover_image: cover, retest_of: initial?.retest_of ?? null, steps,
        }),
      });
      const d = await r.json();
      if (r.status === 422) { setServerProblems(d.problems ?? []); return; }
      if (!r.ok) throw new Error(d.issues?.[0] ? `${d.issues[0].path?.join(".")}: ${d.issues[0].message}` : d.error ?? "Publish failed");
      router.push(`/f/tests/${d.id}`);
      router.refresh();
    } catch (e) {
      setPublishErr(e instanceof Error ? e.message : "Publish failed");
    } finally {
      setPublishing(false);
    }
  }

  const stage = !hasDraft ? 1 : !filters.general && !filters.devices.length && !filters.languages.length && !filters.countries.length ? 2 : 3;
  const canPublish = hasDraft && steps.length > 0 && joins.some((j) => /^https?:\/\//.test(j.url)) && honesty.ok && !publishing;

  return (
    <div className="flex flex-col gap-4">
      <ol aria-label="Progress" className="m-0 flex list-none flex-wrap gap-2 p-0 text-[12.5px] font-semibold">
        {["Product", "Testers", "Steps & budget", "Publish"].map((l, i) => (
          <li key={l} className={`rounded-full px-3 py-1.5 ${i + 1 < stage ? "bg-green-tint text-green-ink" : i + 1 === stage ? "bg-ink text-white" : "bg-page text-mute"}`}>
            {i + 1} {l} {i + 1 < stage ? "✓" : ""}
          </li>
        ))}
      </ol>

      <div className="grid gap-4 [&>*]:min-w-0 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          <section aria-label="Product" className="rounded-[18px] bg-white p-5 shadow-card">
            <form onSubmit={(e) => { e.preventDefault(); runDraft(); }} className="flex flex-col gap-3">
              <TextField value={url} onChange={setUrl} isRequired>
                <Label>Product link</Label>
                <div className="flex flex-wrap gap-2">
                  <Input className="min-w-0 flex-[1_1_260px]" placeholder="https://your-product.com" inputMode="url" />
                  <Button type="submit" isPending={drafting} isDisabled={url.trim().length < 4}>
                    {drafting ? <><Spinner size="sm" color="current" /> Reading…</> : hasDraft ? "Re-analyse" : "Analyse with AI"}
                  </Button>
                </div>
                <Description>Website, web app, TestFlight, Play Store or download page. The AI reads it and drafts the test.</Description>
              </TextField>
              <TextField value={note} onChange={setNote}>
                <Label>Anything testers should know? (optional)</Label>
                <TextArea rows={2} placeholder="e.g. Use a test account; focus on importing notes." />
              </TextField>
            </form>
            {draftErr && <p role="alert" className="mt-3 rounded-xl bg-rose-tint px-3 py-2 text-[13px] text-rose-ink">{draftErr}</p>}
            {meta && (
              <div className="mt-4 flex gap-3 rounded-[14px] bg-cobalt-tint p-3.5">
                <span aria-hidden className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-cobalt" />
                <div className="text-[13.5px] leading-relaxed">
                  <div><strong>{meta.summary}</strong> {meta.research_note}</div>
                  <div className="mt-1 text-[12px] text-mute">
                    Read {meta.read_pages} {meta.read_pages === 1 ? "source" : "sources"}{meta.competitors.length ? ` · compared with ${meta.competitors.slice(0, 3).join(", ")}` : ""} · {Math.round(meta.took_ms / 1000)} s
                  </div>
                </div>
              </div>
            )}
          </section>

          {hasDraft && (
            <section aria-label="About the test" className="grid gap-3 rounded-[18px] bg-white p-5 shadow-card sm:grid-cols-2">
              <TextField value={title} onChange={setTitle} isRequired><Label>Test title</Label><Input /></TextField>
              <TextField value={productName} onChange={setProductName} isRequired><Label>Product name</Label><Input /></TextField>
              <TextField value={summary} onChange={setSummary} className="sm:col-span-2"><Label>What testers read first</Label><TextArea rows={3} /></TextField>
              <TextField value={goals.join("\n")} onChange={(v) => setGoals(v.split("\n").slice(0, 5))} className="sm:col-span-2">
                <Label>What you want to learn (one per line)</Label><TextArea rows={3} />
              </TextField>
            </section>
          )}

          {hasDraft && (
            <section aria-label="Steps" className="rounded-[18px] bg-white p-5 shadow-card">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="m-0 text-[15px] font-bold">Steps testers must reach</h2>
                <span className="text-[12.5px] text-mute">AI-suggested · edit anything</span>
              </div>
              <div className="flex flex-col gap-2">
                {steps.map((s, i) => (
                  <div key={i} className="grid grid-cols-[28px_minmax(0,1fr)] gap-x-3 gap-y-2 rounded-[14px] border border-line p-3 sm:grid-cols-[28px_minmax(0,1fr)_auto_auto_auto]">
                    <span className="num pt-2 text-[12px] font-bold text-mute">{String(i + 1).padStart(2, "0")}</span>
                    <div className="flex min-w-0 flex-col gap-1">
                      <input aria-label={`Step ${i + 1} name`} value={s.label} onChange={(e) => editStep(i, { label: e.target.value })} className="w-full rounded-lg border border-transparent px-2 py-1 text-[14px] font-semibold hover:border-line focus:border-cobalt focus:outline-none" />
                      <div className="flex flex-wrap items-center gap-2 px-2 text-[12px] text-mute">
                        <label className="flex items-center gap-1">Day
                          <select aria-label={`Step ${i + 1} day`} value={s.day_offset} onChange={(e) => { const d = Number(e.target.value); editStep(i, { day_offset: d }); if (d > 0) setDays((x) => Math.max(x, d + 1)); }} className="rounded-md border border-line bg-white px-1 py-0.5">
                            {[0, 1, 2, 6].map((d) => <option key={d} value={d}>{d + 1}</option>)}
                          </select>
                        </label>
                        {s.verification === "sdk" && (
                          <label className="flex items-center gap-1">event
                            <input aria-label={`Step ${i + 1} SDK event`} value={s.sdk_event} onChange={(e) => editStep(i, { sdk_event: snake(e.target.value) })} className="w-36 rounded-md border border-line px-1.5 py-0.5 font-mono text-[11.5px]" />
                          </label>
                        )}
                      </div>
                    </div>
                    <div className="col-start-2 flex gap-1 sm:col-start-auto" role="group" aria-label={`Step ${i + 1} verification`}>
                      {(["recording", "sdk"] as const).map((v) => (
                        <button key={v} type="button" aria-pressed={s.verification === v} onClick={() => editStep(i, { verification: v })}
                          className={`h-8 rounded-full px-3 text-[12px] font-semibold ${s.verification === v ? (v === "sdk" ? "bg-cobalt-tint text-cobalt" : "bg-page text-ink-2") : "text-faint hover:text-ink"}`}>
                          {v === "sdk" ? "SDK" : "Recording"}
                        </button>
                      ))}
                    </div>
                    <label className="col-start-2 flex items-center gap-1 sm:col-start-auto">
                      <input aria-label={`Step ${i + 1} credits`} type="number" min={0} max={1000} value={s.credits} onChange={(e) => editStep(i, { credits: Math.max(0, Math.min(1000, Number(e.target.value) || 0)) })} className="num w-16 rounded-lg border border-line px-2 py-1 text-right text-[14px] font-bold" />
                      <span className="text-[12px] font-semibold text-amber-ink">cr</span>
                    </label>
                    <Button className="col-start-2 sm:col-start-auto" size="sm" variant="ghost" aria-label={`Remove step ${i + 1}`} isDisabled={steps.length <= 1} onPress={() => { setSteps((ss) => ss.filter((_, k) => k !== i)); setBase((b) => b && { ...b, steps: b.steps.filter((_, k) => k !== i) }); }}>✕</Button>
                  </div>
                ))}
                <div className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-3 rounded-[14px] bg-[#FFFCF4] p-3">
                  <span className="num text-[12px] font-bold text-mute">FB</span>
                  <div><div className="text-[14px] font-semibold">Feedback</div><div className="text-[12px] text-mute">Up to, by insight score (4 public rules)</div></div>
                  <label className="flex items-center gap-1"><input aria-label="Feedback pool credits" type="number" min={0} max={1000} value={feedbackPool} onChange={(e) => { setFeedbackPool(Math.max(0, Number(e.target.value) || 0)); setPreset(null); }} className="num w-16 rounded-lg border border-line px-2 py-1 text-right text-[14px] font-bold" /><span className="text-[12px] font-semibold text-amber-ink">cr</span></label>
                </div>
                <div className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-3 rounded-[14px] bg-[#FFFCF4] p-3">
                  <span className="num text-[12px] font-bold text-mute">★</span>
                  <div><div className="text-[14px] font-semibold">First to find a new issue</div><div className="text-[12px] text-mute">Bonus, AI-checked against other testers and public reviews</div></div>
                  <label className="flex items-center gap-1"><input aria-label="First-finder bonus credits" type="number" min={0} max={1000} value={firstFinder} onChange={(e) => { setFirstFinder(Math.max(0, Number(e.target.value) || 0)); setPreset(null); }} className="num w-16 rounded-lg border border-line px-2 py-1 text-right text-[14px] font-bold" /><span className="text-[12px] font-semibold text-amber-ink">cr</span></label>
                </div>
              </div>
              <Button className="mt-3" variant="outline" size="sm" isDisabled={steps.length >= 8} onPress={() => setSteps((ss) => [...ss, { label: "New step", description: "", credits: 5, verification: "recording", sdk_event: `step_${ss.length + 1}`, day_offset: 0 }])}>+ Add step</Button>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-[13px] font-medium">Time a tester needs (minutes)
                  <input type="number" min={5} max={600} value={estMinutes} onChange={(e) => setEstMinutes(Math.max(1, Number(e.target.value) || 0))} className="num rounded-xl border border-line px-3 py-2 text-[14px]" />
                </label>
                <label className="flex flex-col gap-1 text-[13px] font-medium">Spread over (days)
                  <input type="number" min={1} max={14} value={days} onChange={(e) => setDays(Math.max(1, Number(e.target.value) || 1))} className="num rounded-xl border border-line px-3 py-2 text-[14px]" />
                </label>
              </div>
            </section>
          )}

          {hasDraft && (
            <section aria-label="Budget" className="rounded-[18px] bg-white p-5 shadow-card">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="m-0 text-[15px] font-bold">Budget for {spots} testers</h2>
                <span className="text-[12.5px] text-mute">1 credit = €0.10 · you pay only for steps reached</span>
              </div>
              <label className="mb-3 flex items-center gap-2 text-[13px] font-medium">Testers
                <input aria-label="Number of testers" type="number" min={1} max={500} value={spots} onChange={(e) => setSpots(Math.max(1, Math.min(500, Number(e.target.value) || 1)))} className="num w-20 rounded-xl border border-line px-3 py-1.5" />
              </label>
              {base && (
                <div role="group" aria-label="Budget cap" className="grid gap-2 sm:grid-cols-3">
                  {PRESETS.map((p, i) => {
                    const per = maxPerTester(base.steps.map((c) => Math.max(1, Math.round(c * p.factor))), Math.round(base.fb * p.factor), Math.round(base.ff * p.factor));
                    return (
                      <button key={i} type="button" aria-pressed={preset === i} onClick={() => applyPreset(i)}
                        className={`flex flex-col items-start rounded-[14px] px-4 py-3 text-left ${preset === i ? "border-2 border-ink bg-subtle" : "border border-line bg-white"}`}>
                        <span className="num text-[20px] font-extrabold text-amber-ink">{eur(per * spots)}</span>
                        <span className="text-[12px] text-mute">{p.note}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              <div role="group" aria-label="Reward type" className="mt-4 flex flex-wrap gap-2">
                <Pill on={rewardType === "cash"} onPress={() => setRewardType("cash")}>Cash, paid by you</Pill>
                <Pill on={rewardType === "perk"} onPress={() => setRewardType("perk")}>{productName || "Product"} perks</Pill>
                <Pill on={rewardType === "choice"} onPress={() => setRewardType("choice")}>Tester chooses</Pill>
              </div>
              <p className={`mb-0 mt-2 text-[13px] ${rewardType === "perk" ? "text-rose-ink" : "text-mute"}`}>
                {rewardType === "cash" && "Testers redeem credits as cash you send directly (PayPal, Revolut, bank). Alpha never holds money."}
                {rewardType === "perk" && "Perks-only tests fill about 3× slower. Consider adding cash or letting testers choose."}
                {rewardType === "choice" && "Testers pick cash or your perk. Fills fastest."}
              </p>
              {rewardType !== "cash" && (
                <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_160px]">
                  <TextField value={perkDescription} onChange={setPerkDescription} isRequired><Label>Perk</Label><Input placeholder="e.g. 6 months of Pro" /></TextField>
                  <label className="flex flex-col gap-1 text-[13px] font-medium">Real retail value (€)
                    <input type="number" min={0} step={1} value={perkValue} onChange={(e) => setPerkValue(Math.max(0, Number(e.target.value) || 0))} className="num rounded-xl border border-line px-3 py-2 text-[14px]" />
                  </label>
                </div>
              )}
            </section>
          )}

          {hasDraft && (
            <section aria-label="How testers join" className="rounded-[18px] bg-white p-5 shadow-card">
              <h2 className="m-0 mb-1 text-[15px] font-bold">How testers join</h2>
              <p className="m-0 mb-3 text-[13px] text-mute">Testers pick one. Add every way your product can be opened.</p>
              <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Platform">
                {(["web", "ios", "android", "desktop"] as const).map((p) => <Pill key={p} on={platform === p} onPress={() => setPlatform(p)}>{p === "ios" ? "iOS" : p[0].toUpperCase() + p.slice(1)}</Pill>)}
              </div>
              <div className="flex flex-col gap-2">
                {joins.map((j, i) => (
                  <div key={i} className="flex flex-wrap items-center gap-2">
                    <select aria-label="Join option" value={j.kind} onChange={(e) => setJoins((js) => js.map((x, k) => (k === i ? { ...x, kind: e.target.value as JoinKind } : x)))} className="h-10 rounded-xl border border-line bg-white px-2 text-[13px]">
                      {(Object.keys(JOIN_LABEL) as JoinKind[]).map((k) => <option key={k} value={k}>{JOIN_LABEL[k]}</option>)}
                    </select>
                    <input aria-label={`${JOIN_LABEL[j.kind]} URL`} value={j.url} onChange={(e) => setJoins((js) => js.map((x, k) => (k === i ? { ...x, url: e.target.value } : x)))} placeholder="https://" className="h-10 min-w-0 flex-[1_1_220px] rounded-xl border border-line px-3 text-[13.5px]" />
                    <Button size="sm" variant="ghost" aria-label="Remove join option" onPress={() => setJoins((js) => js.filter((_, k) => k !== i))}>✕</Button>
                  </div>
                ))}
                <Button size="sm" variant="outline" className="self-start" isDisabled={joins.length >= 4} onPress={() => setJoins((js) => [...js, { kind: "web", url: "" }])}>+ Add a way to join</Button>
              </div>
            </section>
          )}
        </div>

        <aside className="flex flex-col gap-4">
          <section aria-label="Testers" className="rounded-[18px] bg-white p-5 shadow-card">
            <h2 className="m-0 mb-2 text-[15px] font-bold">Who tests</h2>
            {testerProfile && <p className="m-0 mb-3 text-[13px] text-ink-2">{testerProfile}</p>}
            <div className="mb-2"><Pill on={filters.general} onPress={() => setFilters((f) => ({ ...f, general: !f.general }))}>Anyone (general)</Pill></div>
            {!filters.general && (
              <div className="flex flex-col gap-3">
                <div><div className="mb-1 text-[12px] font-semibold text-mute">Devices</div><div className="flex flex-wrap gap-1.5">{DEVICES.map(([k, l]) => <Pill key={k} on={filters.devices.includes(k)} onPress={() => setFilters((f) => ({ ...f, devices: toggle(f.devices, k) }))}>{l}</Pill>)}</div></div>
                <div><div className="mb-1 text-[12px] font-semibold text-mute">Languages</div><div className="flex flex-wrap gap-1.5">{LANGS.map(([k, l]) => <Pill key={k} on={filters.languages.includes(k)} onPress={() => setFilters((f) => ({ ...f, languages: toggle(f.languages, k) }))}>{l}</Pill>)}</div></div>
                <TextField value={countriesText} onChange={(v) => { setCountriesText(v); setFilters((f) => ({ ...f, countries: v.toUpperCase().split(/[\s,]+/).filter((c) => /^[A-Z]{2}$/.test(c)).slice(0, 20) })); }}>
                  <Label>Countries</Label><Input placeholder="DE, ES, NL (empty = anywhere)" />
                </TextField>
                <div><div className="mb-1 text-[12px] font-semibold text-mute">Skills (used for ranking)</div><div className="flex flex-wrap gap-1.5">{SKILLS.map((k) => <Pill key={k} on={filters.skills.includes(k)} onPress={() => setFilters((f) => ({ ...f, skills: toggle(f.skills, k) }))}>{k}</Pill>)}</div></div>
              </div>
            )}
            <div className="mt-3 rounded-xl bg-page px-3 py-2 text-[13px]">
              <span className="num font-extrabold">{audience?.n ?? "…"}</span> matching testers on Alpha{audience?.avgInsight ? ` · avg insight ${audience.avgInsight}` : ""}
            </div>
          </section>

          <section aria-label="Tester preview" className="rounded-[18px] bg-white p-5 shadow-card">
            <div className="mb-2 text-[12px] font-bold uppercase tracking-wide text-mute">What testers will see</div>
            <div className="rounded-[14px] border border-line p-3">
              <div className="flex items-center gap-2.5">
                <span aria-hidden className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] bg-cobalt-tint font-extrabold text-cobalt">{(productName || "?").slice(0, 1).toUpperCase()}</span>
                <div className="min-w-0 flex-1"><div className="truncate font-bold">{productName || "Your product"}</div><div className="text-[12px] text-mute">{category} · {platform}</div></div>
                <span className="num rounded-full bg-amber-tint px-2.5 py-1 text-[12px] font-bold text-amber-deep">up to {eur(perTester)}</span>
              </div>
              <div className="mt-2 text-[12.5px] text-mute">{steps.length} steps{days > 1 ? ` over ${days} days` : ""} · about {estMinutes} min · {rewardType === "cash" ? "cash" : rewardType === "perk" ? perkDescription || "perk" : `cash or ${perkDescription || "perk"}`}</div>
            </div>
            {hasDraft && (honesty.ok ? (
              <div className="mt-3 rounded-xl bg-green-tint px-3 py-2 text-[12.5px] font-semibold text-green-ink">Honesty check passed: time and earnings are realistic</div>
            ) : (
              <ul className="mb-0 mt-3 list-none rounded-xl bg-rose-tint p-3 text-[12.5px] text-rose-ink">{honesty.problems.map((p) => <li key={p}>{p}</li>)}</ul>
            ))}
            {honesty.warnings.length > 0 && hasDraft && <ul className="mb-0 mt-2 pl-4 text-[12px] text-mute">{honesty.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
          </section>

          <section aria-label="Forecast" className="rounded-[18px] bg-white p-5 shadow-card">
            <div className="flex justify-between text-[12.5px] text-mute"><span>Expected cost</span><span>Fills in (estimate)</span></div>
            <div className="flex justify-between"><span className="num text-[24px] font-extrabold text-amber-ink">{eur(expected)}</span><span className="num text-[24px] font-extrabold">~{fillHours} h</span></div>
            <p className="mb-3 mt-1 text-[12.5px] text-mute">At most {crEur(cap)} if everyone finishes everything. Your first test is free; afterwards €2 per finished tester.</p>
            {serverProblems.length > 0 && <ul role="alert" className="mb-3 list-none rounded-xl bg-rose-tint p-3 text-[12.5px] text-rose-ink">{serverProblems.map((p) => <li key={p}>{p}</li>)}</ul>}
            {publishErr && <p role="alert" className="mb-3 mt-0 text-[12.5px] text-rose-ink">{publishErr}</p>}
            <Button fullWidth size="lg" isDisabled={!canPublish} isPending={publishing} onPress={publish}>Publish test</Button>
            {hasDraft && !joins.some((j) => /^https?:\/\//.test(j.url)) && <p className="mb-0 mt-2 text-[12px] text-mute">Add at least one way to join.</p>}
          </section>
        </aside>
      </div>
    </div>
  );
}
