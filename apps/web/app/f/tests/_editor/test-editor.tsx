"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Spinner } from "@heroui/react";
import { crEur, eur, maxPerTester } from "@/lib/credits";
import { honestyRules } from "@/lib/honesty";
import { DEVICES, LANGUAGES, SKILLS } from "@/lib/tester-options";
import { SdkConnect, type Milestone } from "./sdk-connect";

// Test setup (D32): one page with sections, used to create a test and to edit it later.
// Nothing is applied until the founder presses Save / Publish in the bar at the bottom.

type Verification = "recording" | "sdk";
export type EditorStep = { id?: string; label: string; description: string; credits: number; verification: Verification; sdk_event: string; day_offset: number; reached?: number };
type JoinKind = "web" | "testflight" | "play" | "download";
type Filters = { general: boolean; devices: string[]; languages: string[]; countries: string[]; skills: string[] };
type Platform = "web" | "ios" | "android" | "desktop";

export type EditorInitial = {
  product: { id: string; name: string } | null;
  retest_of?: string | null;
  url: string; title: string; product_name: string; summary: string; tester_profile: string; learning_goals: string[];
  category: string; platform: Platform; join_options: { kind: JoinKind; url: string }[];
  target_filters: Partial<Filters>; spots: number; budget_cap_credits: number; feedback_pool: number; first_finder_bonus: number;
  reward_type: "cash" | "perk" | "choice"; perk_description: string; perk_value_eur: number; est_minutes: number; days: number; steps: EditorStep[];
};
type DraftMeta = { summary: string; research_note: string; competitors: string[]; sources: { title: string; url: string }[]; read_pages: number; took_ms: number };

const SECTIONS = [
  ["product", "Product", "Link, name and what testers read"],
  ["stages", "Stages", "What testers must reach"],
  ["testers", "Testers", "How many, and who"],
  ["budget", "Budget & rewards", "Your maximum and what testers earn"],
  ["review", "Review", "What testers will see"],
] as const;
type SectionKey = (typeof SECTIONS)[number][0];
const JOIN_LABEL: Record<JoinKind, string> = { web: "Web link", testflight: "TestFlight", play: "Google Play", download: "Download" };

const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
const snake = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").replace(/^(\d)/, "s_$1").slice(0, 40) || "stage";
const validUrl = (u: string) => { try { return /^https?:$/.test(new URL(u).protocol); } catch { return false; } };
const niceEur = (cr: number) => Math.max(5, Math.ceil(cr / 10 / 5) * 5); // € rounded up to 5
const inputCls = "h-10 w-full rounded-xl border border-line bg-white px-3 text-[14px] outline-none focus:border-cobalt";
const areaCls = "w-full rounded-xl border border-line bg-white px-3 py-2 text-[14px] leading-relaxed outline-none focus:border-cobalt";

function Field({ label, hint, children, className = "" }: { label: string; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <label className={`flex flex-col gap-1.5 ${className}`}>
      <span className="text-[13px] font-semibold text-ink">{label}</span>
      {children}
      {hint && <span className="text-[12px] text-mute">{hint}</span>}
    </label>
  );
}
function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={`h-8 rounded-full border px-3 text-[12.5px] font-semibold ${on ? "border-ink bg-ink text-white" : "border-line bg-white text-ink-2 hover:border-ink"}`}>{children}</button>
  );
}
function Card({ title, desc, children, action }: { title: string; desc?: React.ReactNode; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="rounded-[18px] border border-line bg-white p-5">
      <div className="mb-4 flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1"><h3 className="m-0 text-[15px] font-bold">{title}</h3>{desc && <p className="m-0 mt-0.5 text-[13px] text-mute">{desc}</p>}</div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function TestEditor({ mode, initial, testId, status = "draft", sessions = 0 }: {
  mode: "create" | "edit"; initial: EditorInitial | null; testId?: string; status?: string; sessions?: number;
}) {
  const router = useRouter();
  const [section, setSection] = useState<SectionKey>("product");
  const [product, setProduct] = useState(initial?.product ?? null);
  const [url, setUrl] = useState(initial?.url ?? "");
  const [note, setNote] = useState("");
  const [drafting, setDrafting] = useState(false);
  const [draftErr, setDraftErr] = useState("");
  const [meta, setMeta] = useState<DraftMeta | null>(null);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [productName, setProductName] = useState(initial?.product_name ?? "");
  const [summary, setSummary] = useState(initial?.summary ?? "");
  const [testerProfile, setTesterProfile] = useState(initial?.tester_profile ?? "");
  const [goals, setGoals] = useState<string[]>(initial?.learning_goals ?? []);
  const [category, setCategory] = useState(initial?.category ?? "general");
  const [platform, setPlatform] = useState<Platform>(initial?.platform ?? "web");
  const [steps, setSteps] = useState<EditorStep[]>(initial?.steps ?? []);
  const [feedbackPool, setFeedbackPool] = useState(initial?.feedback_pool ?? 20);
  const [firstFinder, setFirstFinder] = useState(initial?.first_finder_bonus ?? 8);
  const [spots, setSpots] = useState(initial?.spots ?? 10);
  const [capEur, setCapEur] = useState(initial ? Math.round(initial.budget_cap_credits / 10) : 0);
  const [rewardType, setRewardType] = useState<EditorInitial["reward_type"]>(initial?.reward_type ?? "cash");
  const [perkDescription, setPerkDescription] = useState(initial?.perk_description ?? "");
  const [perkValue, setPerkValue] = useState(initial?.perk_value_eur ?? 0);
  const [filters, setFilters] = useState<Filters>({ general: false, devices: [], languages: [], countries: [], skills: [], ...(initial?.target_filters ?? {}) });
  const [countriesText, setCountriesText] = useState((initial?.target_filters?.countries ?? []).join(", "));
  const [joins, setJoins] = useState<{ kind: JoinKind; url: string }[]>(initial?.join_options ?? []);
  const [estMinutes, setEstMinutes] = useState(initial?.est_minutes ?? 20);
  const [days, setDays] = useState(initial?.days ?? 1);
  const [cover, setCover] = useState<string | null>(null);
  const [audience, setAudience] = useState<{ n: number; avgInsight: number | null } | null>(null);
  const [saving, setSaving] = useState<"" | "draft" | "publish" | "save">("");
  const [problems, setProblems] = useState<string[]>([]);
  const [saveErr, setSaveErr] = useState("");
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [registering, setRegistering] = useState(false);

  const capCr = Math.round(capEur * 10);
  const perTester = maxPerTester(steps.map((s) => s.credits), feedbackPool, firstFinder);
  const need = perTester * spots;
  const honesty = useMemo(
    () => honestyRules({ steps, est_minutes: estMinutes, days, spots, budget_cap_credits: capCr, feedback_pool: feedbackPool, first_finder_bonus: firstFinder, reward_type: rewardType, perk_description: perkDescription, perk_value_eur: perkValue }),
    [steps, estMinutes, days, spots, capCr, feedbackPool, firstFinder, rewardType, perkDescription, perkValue],
  );

  // ---------- payload + dirty tracking ----------
  const payload = (publish: boolean) => ({
    product_id: product?.id ?? null, title: title.trim() || `${productName || "My product"} test`, product_name: productName.trim() || "My product", product_url: url.trim(),
    summary, tester_profile: testerProfile, learning_goals: goals.map((g) => g.trim()).filter(Boolean),
    research: { note: meta?.research_note ?? "", competitors: meta?.competitors ?? [], sources: meta?.sources?.slice(0, 8) ?? [] },
    category, platform, join_options: joins.filter((j) => validUrl(j.url)), target_filters: filters, spots, budget_cap_credits: capCr,
    feedback_pool: feedbackPool, first_finder_bonus: firstFinder, reward_type: rewardType, perk_description: perkDescription, perk_value_eur: perkValue,
    est_minutes: estMinutes, days, cover_image: cover, retest_of: initial?.retest_of ?? null,
    steps: steps.map(({ reached: _r, ...s }) => s), publish,
  });
  const snapshot = JSON.stringify(payload(false));
  const base = useRef<string | null>(null);
  useEffect(() => { if (base.current === null) base.current = snapshot; }, [snapshot]);
  const dirty = base.current !== null && base.current !== snapshot;
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty && !saving) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, saving]);

  // ---------- audience count ----------
  useEffect(() => {
    const t = setTimeout(async () => {
      const r = await fetch("/api/f/audience", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(filters) }).catch(() => null);
      if (r?.ok) setAudience(await r.json());
    }, 400);
    return () => clearTimeout(t);
  }, [filters]);

  // ---------- product registration (gives the SDK key before the test exists) ----------
  async function ensureProduct(): Promise<{ id: string; name: string } | null> {
    if (product) return product;
    if (!validUrl(url)) return null;
    setRegistering(true);
    try {
      const r = await fetch("/api/f/products", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: url.trim(), name: productName.trim() || undefined }) });
      const j = await r.json();
      if (!r.ok) { setDraftErr(j.error ?? "Couldn't register this link"); return null; }
      const p = { id: j.id, name: j.name };
      setProduct(p);
      if (!productName) setProductName(j.name);
      return p;
    } finally { setRegistering(false); }
  }
  useEffect(() => {
    if (!joins.length && validUrl(url)) setJoins([{ kind: "web", url: url.trim() }]);
  }, [url, joins.length]);

  // ---------- optional AI draft ----------
  async function runDraft() {
    setDrafting(true); setDraftErr("");
    try {
      const r = await fetch("/api/ai/draft", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url, note }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Draft failed");
      setMeta(d);
      setProductName((v) => v || d.product_name);
      setTitle((t) => t || `${d.product_name}: first test`);
      setSummary((v) => v || d.summary);
      setTesterProfile((v) => v || d.tester_profile);
      setGoals((g) => (g.length ? g : d.learning_goals));
      setCategory(d.category);
      setPlatform(d.platform);
      setCover(d.cover_image);
      setFilters((f) => ({ ...f, languages: f.languages.length ? f.languages : d.languages?.filter((l: string) => LANGUAGES.some((x) => x.id === l)) ?? [] }));
      if (!steps.length) {
        setSteps(d.steps.map((s: EditorStep) => ({ ...s, verification: "recording" as const })));
        setEstMinutes(d.est_minutes);
        setDays(Math.max(d.days, d.steps.some((s: EditorStep) => s.day_offset > 0) ? 2 : 1));
      }
      setFeedbackPool(d.feedback_pool);
      setFirstFinder(d.first_finder_bonus);
      if (!capEur) setCapEur(niceEur(maxPerTester((steps.length ? steps : d.steps).map((s: EditorStep) => s.credits), d.feedback_pool, d.first_finder_bonus) * spots));
      await ensureProduct();
    } catch (e) {
      setDraftErr(e instanceof Error ? e.message : "Draft failed");
    } finally { setDrafting(false); }
  }

  // ---------- stages ----------
  const editStep = (i: number, patch: Partial<EditorStep>) => setSteps((ss) => ss.map((s, k) => (k === i ? { ...s, ...patch } : s)));
  const move = (i: number, d: -1 | 1) => setSteps((ss) => { const a = [...ss]; const j = i + d; if (j < 0 || j >= a.length) return a; [a[i], a[j]] = [a[j], a[i]]; return a; });
  const fromMilestone = (m: Milestone): EditorStep => ({
    label: m.label, description: "", credits: 5, verification: "sdk", sdk_event: m.name,
    day_offset: /day_?2|next_day|came_back|return/i.test(m.name) || m.offset_s > 20 * 3600 ? 1 : 0,
  });
  const added = new Set(steps.filter((s) => s.verification === "sdk").map((s) => s.sdk_event));
  function addMilestones(ms: Milestone[]) {
    setSteps((ss) => {
      const have = new Set(ss.map((s) => s.sdk_event));
      const next = [...ss, ...ms.filter((m) => !have.has(m.name)).map(fromMilestone)].slice(0, 12);
      if (next.some((s) => s.day_offset > 0)) setDays((d) => Math.max(d, 2));
      setEstMinutes((e) => Math.max(e, next.length * 3 + 5));
      return next;
    });
    if (!capEur) setCapEur(niceEur(maxPerTester([...steps.map((s) => s.credits), ...ms.map(() => 5)], feedbackPool, firstFinder) * spots));
  }

  // ---------- budget helpers ----------
  function scaleRewards(target: number) {
    if (!spots || !perTester) return;
    const f = target / (perTester * spots);
    const nextSteps = steps.map((s) => ({ ...s, credits: Math.max(1, Math.floor(s.credits * f)) }));
    const ff = Math.floor(firstFinder * f);
    // Rounding down leaves a little over: it goes to the feedback pool, so the budget is used exactly.
    const fb = Math.max(0, Math.floor(target / spots) - nextSteps.reduce((a, s) => a + s.credits, 0) - ff);
    setSteps(nextSteps); setFirstFinder(ff); setFeedbackPool(fb);
  }

  // ---------- save ----------
  async function save(kind: "draft" | "publish" | "save") {
    setSaving(kind); setSaveErr(""); setProblems([]);
    try {
      const p = await ensureProduct();
      const body = { ...payload(kind === "publish" || (kind === "save" && status !== "draft")), product_id: p?.id ?? null };
      const r = await fetch(mode === "create" ? "/api/f/tests" : `/api/f/tests/${testId}`, { method: mode === "create" ? "POST" : "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json();
      if (r.status === 422) { setProblems(d.problems ?? []); setSection("review"); return; }
      if (!r.ok) throw new Error(d.issues?.[0] ? `${d.issues[0].path?.join(".")}: ${d.issues[0].message}` : d.error ?? "Save failed");
      base.current = JSON.stringify(payload(false));
      setSavedAt(Date.now());
      if (mode === "create") router.push(d.status === "live" ? `/f/tests/${d.id}` : `/f/tests/${d.id}?tab=settings`);
      else if (kind === "publish") router.push(`/f/tests/${d.id}`);
      router.refresh();
    } catch (e) {
      setSaveErr(e instanceof Error ? e.message : "Save failed");
    } finally { setSaving(""); }
  }

  // ---------- section status ----------
  const done: Record<SectionKey, boolean> = {
    product: validUrl(url) && productName.trim().length > 0 && joins.some((j) => validUrl(j.url)),
    stages: steps.length > 0,
    testers: spots > 0,
    budget: capCr > 0 && need <= capCr && (rewardType === "cash" || (!!perkDescription.trim() && perkValue > 0)),
    review: honesty.ok,
  };
  const idx = SECTIONS.findIndex(([k]) => k === section);
  const next = SECTIONS[idx + 1]?.[0];
  const goNext = async () => { if (section === "product") await ensureProduct(); if (next) setSection(next); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const live = status === "live" || status === "paused";
  const canPublish = Object.values(done).every(Boolean);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-5 [&>*]:min-w-0 lg:grid-cols-[230px_minmax(0,1fr)]">
        {/* Section nav */}
        <nav aria-label="Test setup" className="lg:sticky lg:top-4 lg:self-start">
          <ol className="m-0 flex list-none gap-1 overflow-x-auto p-0 lg:flex-col">
            {SECTIONS.map(([key, label, hint], i) => (
              <li key={key} className="shrink-0">
                <button type="button" onClick={async () => { if (section === "product") await ensureProduct(); setSection(key); }} aria-current={section === key ? "step" : undefined}
                  className={`flex w-full items-center gap-3 rounded-[12px] px-3 py-2.5 text-left ${section === key ? "bg-ink text-white" : "hover:bg-page"}`}>
                  <span className={`num inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11.5px] font-bold ${section === key ? "bg-white text-ink" : done[key] ? "bg-green-tint text-green-ink" : "bg-page text-mute"}`}>{done[key] && section !== key ? "✓" : i + 1}</span>
                  <span className="min-w-0"><span className="block text-[13.5px] font-semibold">{label}</span><span className={`hidden text-[11.5px] lg:block ${section === key ? "text-white/70" : "text-mute"}`}>{hint}</span></span>
                </button>
              </li>
            ))}
          </ol>
          {live && sessions > 0 && <p className="mt-3 hidden rounded-[12px] bg-amber-tint px-3 py-2 text-[12px] text-amber-deep lg:block">{sessions} testers already joined. Changes apply to everyone from the moment you save; credits already earned never go down.</p>}
        </nav>

        <div className="flex min-w-0 flex-col gap-4">
          {/* ---------------- Product ---------------- */}
          {section === "product" && (
            <>
              <Card title="Your product" desc="The link testers open. Alpha registers your product from it and gives you an SDK key.">
                <div className="grid gap-4">
                  <Field label="Product link" hint="Website, web app, TestFlight, Play Store or download page.">
                    <div className="flex flex-wrap gap-2">
                      <input className={`${inputCls} min-w-0 flex-[1_1_260px]`} value={url} onChange={(e) => { setUrl(e.target.value); if (mode === "create") setProduct(null); }} onBlur={() => ensureProduct()} placeholder="https://your-product.com" inputMode="url" />
                      <Button variant="outline" isPending={drafting} isDisabled={!validUrl(url)} onPress={runDraft}>{drafting ? <><Spinner size="sm" color="current" /> Reading your site…</> : "✦ Draft with AI"}</Button>
                    </div>
                  </Field>
                  <p className="m-0 -mt-2 text-[12px] text-mute">Optional: <b>Draft with AI</b> reads your site (Tavily + Gemini) and fills in the description, the testers to look for and suggested stages. You can also write everything yourself.</p>
                  {draftErr && <p role="alert" className="m-0 rounded-xl bg-rose-tint px-3 py-2 text-[13px] text-rose-ink">{draftErr}</p>}
                  {meta && (
                    <div className="flex gap-3 rounded-[14px] bg-cobalt-tint p-3.5 text-[13px] leading-relaxed">
                      <span aria-hidden className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-cobalt" />
                      <div><strong>{meta.summary}</strong> {meta.research_note}<div className="mt-1 text-[12px] text-mute">Read {meta.read_pages} sources{meta.competitors.length ? ` · compared with ${meta.competitors.slice(0, 3).join(", ")}` : ""} · {Math.round(meta.took_ms / 1000)} s</div></div>
                    </div>
                  )}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Product name"><input className={inputCls} value={productName} onChange={(e) => setProductName(e.target.value)} placeholder="Noteflow" /></Field>
                    <Field label="Test title"><input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Noteflow: first test" /></Field>
                  </div>
                  <Field label="What testers read first"><textarea className={areaCls} rows={3} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="What your product does, in two sentences." /></Field>
                  <Field label="What you want to learn" hint="One per line, up to 5. The AI analysis answers these."><textarea className={areaCls} rows={3} value={goals.join("\n")} onChange={(e) => setGoals(e.target.value.split("\n").slice(0, 5))} placeholder={"Can students import notes without help?\nWould they pay €6/month?"} /></Field>
                  {mode === "create" && <Field label="Note for the AI draft (optional)"><input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Use a test account; focus on importing notes." /></Field>}
                </div>
              </Card>
              <Card title="How testers open it" desc="Testers pick one. Add every way your product can be opened.">
                <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Platform">
                  {(["web", "ios", "android", "desktop"] as const).map((p) => <Chip key={p} on={platform === p} onClick={() => setPlatform(p)}>{p === "ios" ? "iOS" : p[0].toUpperCase() + p.slice(1)}</Chip>)}
                </div>
                <div className="flex flex-col gap-2">
                  {joins.map((j, i) => (
                    <div key={i} className="flex flex-wrap items-center gap-2">
                      <select aria-label="Join option" value={j.kind} onChange={(e) => setJoins((js) => js.map((x, k) => (k === i ? { ...x, kind: e.target.value as JoinKind } : x)))} className="h-10 rounded-xl border border-line bg-white px-2 text-[13px]">
                        {(Object.keys(JOIN_LABEL) as JoinKind[]).map((k) => <option key={k} value={k}>{JOIN_LABEL[k]}</option>)}
                      </select>
                      <input aria-label={`${JOIN_LABEL[j.kind]} URL`} value={j.url} onChange={(e) => setJoins((js) => js.map((x, k) => (k === i ? { ...x, url: e.target.value } : x)))} placeholder="https://" className={`${inputCls} min-w-0 flex-[1_1_220px]`} />
                      <Button size="sm" variant="ghost" aria-label="Remove" onPress={() => setJoins((js) => js.filter((_, k) => k !== i))}>✕</Button>
                    </div>
                  ))}
                  <Button size="sm" variant="outline" className="self-start" isDisabled={joins.length >= 4} onPress={() => setJoins((js) => [...js, { kind: "web", url: "" }])}>+ Add a way to open it</Button>
                </div>
              </Card>
            </>
          )}

          {/* ---------------- Stages ---------------- */}
          {section === "stages" && (
            <>
              {product ? (
                <SdkConnect productId={product.id} productName={productName || product.name} added={added} onAdd={(m) => addMilestones([m])} onAddAll={addMilestones} />
              ) : (
                <div className="rounded-[18px] border border-dashed border-line bg-subtle p-5 text-[13.5px] text-mute">
                  Add your product link first, then connect the SDK here and your stages appear on their own.{" "}
                  <button type="button" className="link font-semibold" onClick={() => setSection("product")}>Go to Product</button>
                  {registering && <Spinner size="sm" className="ml-2" />}
                </div>
              )}
              <Card title={`Stages in this test (${steps.length})`} desc="Testers earn credits for every stage they really reach. SDK stages are verified by your code; the others by AI on the screen recording."
                action={<Button size="sm" variant="outline" isDisabled={steps.length >= 12} onPress={() => setSteps((ss) => [...ss, { label: "New stage", description: "", credits: 5, verification: "recording", sdk_event: `stage_${ss.length + 1}`, day_offset: 0 }])}>+ Add manually</Button>}>
                {steps.length ? (
                  <ol className="m-0 flex list-none flex-col gap-2 p-0">
                    {steps.map((s, i) => (
                      <li key={s.id ?? `${s.sdk_event}-${i}`} className="grid grid-cols-[26px_minmax(0,1fr)] items-start gap-x-3 gap-y-2 rounded-[14px] border border-line p-3 sm:grid-cols-[26px_minmax(0,1fr)_auto]">
                        <div className="flex flex-col items-center pt-1.5">
                          <span className="num text-[12px] font-bold text-mute">{i + 1}</span>
                          <button type="button" aria-label={`Move stage ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)} className="text-[11px] text-faint hover:text-ink disabled:opacity-30">▲</button>
                          <button type="button" aria-label={`Move stage ${i + 1} down`} disabled={i === steps.length - 1} onClick={() => move(i, 1)} className="text-[11px] text-faint hover:text-ink disabled:opacity-30">▼</button>
                        </div>
                        <div className="flex min-w-0 flex-col gap-1.5">
                          <input aria-label={`Stage ${i + 1} name`} value={s.label} onChange={(e) => editStep(i, { label: e.target.value })} className="w-full rounded-lg border border-transparent px-2 py-1 text-[14.5px] font-semibold hover:border-line focus:border-cobalt focus:outline-none" />
                          <div className="flex flex-wrap items-center gap-2 px-2 text-[12px] text-mute">
                            <div className="inline-flex rounded-full bg-page p-0.5" role="group" aria-label={`Stage ${i + 1} verified by`}>
                              {(["sdk", "recording"] as const).map((v) => (
                                <button key={v} type="button" aria-pressed={s.verification === v} onClick={() => editStep(i, { verification: v, sdk_event: v === "sdk" && /^stage_\d+$/.test(s.sdk_event) ? snake(s.label) : s.sdk_event })}
                                  className={`rounded-full px-2.5 py-0.5 font-semibold ${s.verification === v ? (v === "sdk" ? "bg-cobalt text-white" : "bg-white text-ink shadow-sm") : "text-mute hover:text-ink"}`}>{v === "sdk" ? "SDK" : "Recording"}</button>
                              ))}
                            </div>
                            {s.verification === "sdk" ? (
                              <label className="flex items-center gap-1"><code className="font-mono text-[11.5px]">alpha.step(&apos;</code>
                                <input aria-label={`Stage ${i + 1} event`} value={s.sdk_event} onChange={(e) => editStep(i, { sdk_event: snake(e.target.value) })} className="w-36 rounded-md border border-line px-1.5 py-0.5 font-mono text-[11.5px]" /><code className="font-mono text-[11.5px]">&apos;)</code></label>
                            ) : <span>AI checks it on the screen recording</span>}
                            <label className="flex items-center gap-1">· day
                              <select aria-label={`Stage ${i + 1} day`} value={s.day_offset} onChange={(e) => { const d = Number(e.target.value); editStep(i, { day_offset: d }); if (d > 0) setDays((x) => Math.max(x, d + 1)); }} className="rounded-md border border-line bg-white px-1 py-0.5">
                                {[0, 1, 2, 6].map((d) => <option key={d} value={d}>{d + 1}</option>)}
                              </select>
                            </label>
                            {s.reached ? <span className="text-green-ink">· {s.reached} reached</span> : null}
                          </div>
                        </div>
                        <div className="col-start-2 flex items-center gap-1.5 sm:col-start-auto">
                          <label className="flex items-center gap-1">
                            <input aria-label={`Stage ${i + 1} credits`} type="number" min={0} max={1000} value={s.credits} onChange={(e) => editStep(i, { credits: Math.max(0, Math.min(1000, Number(e.target.value) || 0)) })} className="num w-16 rounded-lg border border-line px-2 py-1 text-right text-[14px] font-bold" />
                            <span className="text-[12px] font-semibold text-amber-ink">cr</span>
                          </label>
                          <Button size="sm" variant="ghost" aria-label={`Remove stage ${i + 1}`} isDisabled={!!s.reached} onPress={() => setSteps((ss) => ss.filter((_, k) => k !== i))}>✕</Button>
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : <p className="m-0 rounded-[14px] bg-subtle p-4 text-center text-[13px] text-mute">No stages yet. Add the ones your SDK detected above, use <b>Draft with AI</b> in Product, or add them manually.</p>}
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <Field label="Time a tester needs (minutes)"><input type="number" min={5} max={600} value={estMinutes} onChange={(e) => setEstMinutes(Math.max(1, Number(e.target.value) || 0))} className={`${inputCls} num`} /></Field>
                  <Field label="Spread over (days)" hint="Use 2+ days to measure if people come back."><input type="number" min={1} max={14} value={days} onChange={(e) => setDays(Math.max(1, Number(e.target.value) || 1))} className={`${inputCls} num`} /></Field>
                </div>
              </Card>
            </>
          )}

          {/* ---------------- Testers ---------------- */}
          {section === "testers" && (
            <Card title="Who tests" desc="Alpha matches testers by these filters first, then by fit (skills, past insight, fresh eyes).">
              <div className="grid gap-5">
                <div className="grid gap-4 sm:grid-cols-[180px_minmax(0,1fr)]">
                  <Field label="Number of testers"><input type="number" min={Math.max(1, sessions)} max={500} value={spots} onChange={(e) => setSpots(Math.max(1, Math.min(500, Number(e.target.value) || 1)))} className={`${inputCls} num`} /></Field>
                  <Field label="Ideal tester (optional)"><input className={inputCls} value={testerProfile} onChange={(e) => setTesterProfile(e.target.value)} placeholder="University students who take lecture notes" /></Field>
                </div>
                <div className="flex flex-wrap items-center gap-2"><Chip on={filters.general} onClick={() => setFilters((f) => ({ ...f, general: !f.general }))}>Anyone can join</Chip><span className="text-[12px] text-mute">or narrow it down:</span></div>
                {!filters.general && (
                  <div className="grid gap-4">
                    <div><div className="mb-1.5 text-[13px] font-semibold">Devices</div><div className="flex flex-wrap gap-1.5">{DEVICES.map((d) => <Chip key={d.id} on={filters.devices.includes(d.id)} onClick={() => setFilters((f) => ({ ...f, devices: toggle(f.devices, d.id) }))}>{d.label}</Chip>)}</div></div>
                    <div><div className="mb-1.5 text-[13px] font-semibold">Languages</div><div className="flex flex-wrap gap-1.5">{LANGUAGES.map((l) => <Chip key={l.id} on={filters.languages.includes(l.id)} onClick={() => setFilters((f) => ({ ...f, languages: toggle(f.languages, l.id) }))}>{l.label}</Chip>)}</div></div>
                    <Field label="Countries" hint="Two-letter codes. Empty = anywhere."><input className={inputCls} value={countriesText} onChange={(e) => { const v = e.target.value; setCountriesText(v); setFilters((f) => ({ ...f, countries: v.toUpperCase().split(/[\s,]+/).filter((c) => /^[A-Z]{2}$/.test(c)).slice(0, 20) })); }} placeholder="DE, ES, NL" /></Field>
                    <div><div className="mb-1.5 text-[13px] font-semibold">Skills <span className="font-normal text-mute">(used for ranking)</span></div><div className="flex flex-wrap gap-1.5">{SKILLS.map((k) => <Chip key={k} on={filters.skills.includes(k)} onClick={() => setFilters((f) => ({ ...f, skills: toggle(f.skills, k) }))}>{k}</Chip>)}</div></div>
                  </div>
                )}
                <div className="rounded-[14px] bg-page px-4 py-3 text-[13.5px]"><span className="num text-[18px] font-extrabold">{audience?.n ?? "…"}</span> testers on Alpha match{audience?.avgInsight ? ` · average insight ${audience.avgInsight}` : ""}</div>
              </div>
            </Card>
          )}

          {/* ---------------- Budget ---------------- */}
          {section === "budget" && (
            <>
              <Card title="Maximum budget" desc="The most this test can ever cost you. Testers are only paid for stages they really reach, so you usually spend less.">
                <div className="grid gap-4 sm:grid-cols-[220px_180px_minmax(0,1fr)] sm:items-end">
                  <Field label="Maximum budget (€)">
                    <div className="relative"><span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[15px] font-bold text-amber-ink">€</span>
                      <input type="number" min={0} max={100000} step={5} value={capEur || ""} onChange={(e) => setCapEur(Math.max(0, Math.min(100000, Number(e.target.value) || 0)))} placeholder="60" className={`${inputCls} num h-12 pl-8 text-[20px] font-extrabold text-amber-ink`} /></div>
                  </Field>
                  <Field label="Testers"><input type="number" min={Math.max(1, sessions)} max={500} value={spots} onChange={(e) => setSpots(Math.max(1, Math.min(500, Number(e.target.value) || 1)))} className={`${inputCls} num h-12 text-[18px] font-bold`} /></Field>
                  <div className="text-[13px] text-mute">Allowance per tester: <b className="num text-ink">{spots ? eur(Math.floor(capCr / spots)) : "—"}</b></div>
                </div>
                {capCr > 0 && perTester > 0 && (need > capCr ? (
                  <div className="mt-4 rounded-[14px] bg-rose-tint p-4">
                    <div className="font-semibold text-rose-ink">Rewards add up to {eur(need)} for {spots} testers, above your {eur(capCr)} maximum.</div>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <Button size="sm" onPress={() => scaleRewards(capCr)}>Fit rewards to {eur(capCr)}</Button>
                      {Math.floor(capCr / perTester) >= 1 && <Button size="sm" variant="outline" onPress={() => setSpots(Math.max(sessions, Math.floor(capCr / perTester)))}>Lower to {Math.floor(capCr / perTester)} testers</Button>}
                      <Button size="sm" variant="outline" onPress={() => setCapEur(niceEur(need))}>Raise maximum to {eur(niceEur(need) * 10)}</Button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-4 flex flex-wrap items-center gap-3 rounded-[14px] bg-green-tint p-4 text-[13.5px] text-green-ink">
                    <span className="flex-1">Fits: up to <b className="num">{eur(perTester)}</b> per tester × {spots} = <b className="num">{eur(need)}</b> of your <b className="num">{eur(capCr)}</b> maximum.</span>
                    {need < capCr * 0.8 && <Button size="sm" variant="outline" onPress={() => scaleRewards(capCr)}>Use the full budget</Button>}
                  </div>
                ))}
                {!capCr && <p className="mb-0 mt-3 text-[12.5px] text-rose-ink">Set a maximum budget.</p>}
              </Card>
              <Card title="What testers earn" desc="1 credit = €0.10. The same offer for everyone; testers see exactly this before they join.">
                <ul className="m-0 flex list-none flex-col divide-y divide-page p-0">
                  {steps.map((s, i) => (
                    <li key={s.id ?? `${s.sdk_event}-${i}`} className="flex items-center gap-3 py-2">
                      <span className="num w-5 text-[12px] font-bold text-mute">{i + 1}</span><span className="min-w-0 flex-1 truncate text-[13.5px]">{s.label}</span>
                      <input aria-label={`${s.label} credits`} type="number" min={0} max={1000} value={s.credits} onChange={(e) => editStep(i, { credits: Math.max(0, Math.min(1000, Number(e.target.value) || 0)) })} className="num w-16 rounded-lg border border-line px-2 py-1 text-right text-[13.5px] font-bold" />
                      <span className="w-14 text-[12px] text-amber-ink">cr · {eur(s.credits)}</span>
                    </li>
                  ))}
                  <li className="flex items-center gap-3 py-2"><span className="w-5 text-[12px] font-bold text-mute">FB</span><span className="min-w-0 flex-1 text-[13.5px]">Feedback, by insight score <span className="text-mute">(up to)</span></span>
                    <input aria-label="Feedback pool credits" type="number" min={0} max={1000} value={feedbackPool} onChange={(e) => setFeedbackPool(Math.max(0, Number(e.target.value) || 0))} className="num w-16 rounded-lg border border-line px-2 py-1 text-right text-[13.5px] font-bold" /><span className="w-14 text-[12px] text-amber-ink">cr · {eur(feedbackPool)}</span></li>
                  <li className="flex items-center gap-3 py-2"><span className="w-5 text-[12px] font-bold text-mute">★</span><span className="min-w-0 flex-1 text-[13.5px]">First to find a new issue <span className="text-mute">(bonus)</span></span>
                    <input aria-label="First-finder bonus credits" type="number" min={0} max={1000} value={firstFinder} onChange={(e) => setFirstFinder(Math.max(0, Number(e.target.value) || 0))} className="num w-16 rounded-lg border border-line px-2 py-1 text-right text-[13.5px] font-bold" /><span className="w-14 text-[12px] text-amber-ink">cr · {eur(firstFinder)}</span></li>
                  <li className="flex items-center gap-3 py-2.5 font-bold"><span className="w-5" /><span className="flex-1">Up to, per tester</span><span className="num text-amber-ink">{crEur(perTester)}</span></li>
                </ul>
              </Card>
              <Card title="How you pay testers" desc="Alpha never holds money: you pay testers directly.">
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Reward type">
                  <Chip on={rewardType === "cash"} onClick={() => setRewardType("cash")}>Cash</Chip>
                  <Chip on={rewardType === "perk"} onClick={() => setRewardType("perk")}>{productName || "Product"} perks</Chip>
                  <Chip on={rewardType === "choice"} onClick={() => setRewardType("choice")}>Tester chooses</Chip>
                </div>
                <p className={`mb-0 mt-2 text-[12.5px] ${rewardType === "perk" ? "text-rose-ink" : "text-mute"}`}>
                  {rewardType === "cash" && "PayPal, Revolut or bank transfer, sent by you."}
                  {rewardType === "perk" && "Perks-only tests fill about 3× slower. Consider letting testers choose."}
                  {rewardType === "choice" && "Testers pick cash or your perk. Fills fastest."}
                </p>
                {rewardType !== "cash" && (
                  <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_170px]">
                    <Field label="Perk"><input className={inputCls} value={perkDescription} onChange={(e) => setPerkDescription(e.target.value)} placeholder="6 months of Pro" /></Field>
                    <Field label="Real retail value (€)"><input type="number" min={0} value={perkValue} onChange={(e) => setPerkValue(Math.max(0, Number(e.target.value) || 0))} className={`${inputCls} num`} /></Field>
                  </div>
                )}
              </Card>
            </>
          )}

          {/* ---------------- Review ---------------- */}
          {section === "review" && (
            <>
              <Card title="What testers will see">
                <div className="rounded-[14px] border border-line p-4">
                  <div className="flex items-center gap-3">
                    <span aria-hidden className="inline-flex h-10 w-10 items-center justify-center rounded-[11px] bg-cobalt-tint text-[16px] font-extrabold text-cobalt">{(productName || "?").slice(0, 1).toUpperCase()}</span>
                    <div className="min-w-0 flex-1"><div className="truncate font-bold">{title || productName || "Your test"}</div><div className="text-[12px] text-mute">{category} · {platform} · about {estMinutes} min{days > 1 ? ` over ${days} days` : ""}</div></div>
                    <span className="num rounded-full bg-amber-tint px-3 py-1 text-[13px] font-bold text-amber-deep">up to {eur(perTester)}</span>
                  </div>
                  {summary && <p className="mb-0 mt-3 text-[13px] text-ink-2">{summary}</p>}
                  <ol className="mb-0 mt-3 flex list-none flex-col gap-1 p-0 text-[13px]">{steps.map((s, i) => <li key={i} className="flex justify-between gap-2"><span>{i + 1}. {s.label}</span><span className="num text-amber-ink">{s.credits} cr</span></li>)}</ol>
                </div>
              </Card>
              <Card title="Checks">
                <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[13px]">
                  {SECTIONS.slice(0, 4).map(([k, label]) => (
                    <li key={k} className="flex items-center gap-2">{done[k] ? <span className="text-green-ink">✓</span> : <span className="text-rose-ink">•</span>}<span className={done[k] ? "" : "text-rose-ink"}>{label}{done[k] ? "" : " needs attention"}</span>{!done[k] && <button type="button" className="link text-[12.5px] font-semibold" onClick={() => setSection(k)}>Fix</button>}</li>
                  ))}
                </ul>
                {honesty.ok
                  ? <div className="mt-3 rounded-xl bg-green-tint px-3 py-2 text-[12.5px] font-semibold text-green-ink">Honesty check passed: time and earnings are realistic.</div>
                  : <ul className="mb-0 mt-3 list-none rounded-xl bg-rose-tint p-3 text-[12.5px] text-rose-ink">{honesty.problems.map((p) => <li key={p}>{p}</li>)}</ul>}
                {honesty.warnings.length > 0 && <ul className="mb-0 mt-2 pl-4 text-[12px] text-mute">{honesty.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
                {problems.length > 0 && <ul role="alert" className="mb-0 mt-3 list-none rounded-xl bg-rose-tint p-3 text-[12.5px] text-rose-ink">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
                <p className="mb-0 mt-3 text-[12.5px] text-mute">Most tests spend about 70% of the maximum ({eur(Math.round(Math.min(need, capCr) * 0.7))}). Your first test is free; afterwards €2 per finished tester.</p>
              </Card>
            </>
          )}

          {next && <div className="flex justify-end"><Button variant="outline" onPress={goNext}>Continue to {SECTIONS[idx + 1][1]} →</Button></div>}
        </div>
      </div>

      {/* Save bar */}
      <div className="sticky bottom-3 z-30 rounded-[16px] border border-line bg-white/95 px-4 py-3 shadow-[0_8px_30px_rgba(24,24,27,0.14)] backdrop-blur">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1 text-[13px]">
            <span className="num font-bold text-amber-ink">Max {capCr ? eur(capCr) : "—"}</span>
            <span className="text-mute"> · {spots} testers · up to {eur(perTester)} each · {steps.length} stages</span>
            <span className="ml-2 text-[12px]">{dirty ? <span className="font-semibold text-amber-ink">● Unsaved changes</span> : savedAt ? <span className="text-green-ink">Saved ✓</span> : null}</span>
            {saveErr && <div role="alert" className="text-[12.5px] text-rose-ink">{saveErr}</div>}
          </div>
          {mode === "edit" && dirty && <Button variant="ghost" onPress={() => { base.current = snapshot; window.location.reload(); }} isDisabled={!!saving}>Discard</Button>}
          {mode === "create" || status === "draft" ? (
            <>
              <Button variant="outline" isPending={saving === "draft"} isDisabled={!!saving || !validUrl(url) || !steps.length || (mode === "edit" && !dirty)} onPress={() => save("draft")}>{mode === "create" ? "Save draft" : "Save"}</Button>
              <Button isPending={saving === "publish"} isDisabled={!!saving || !canPublish} onPress={() => save("publish")}>Publish test</Button>
            </>
          ) : (
            <Button isPending={saving === "save"} isDisabled={!!saving || !dirty || !canPublish} onPress={() => save("save")}>Save changes</Button>
          )}
        </div>
      </div>
    </div>
  );
}
