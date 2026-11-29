"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Button, Input, Label, TextArea, TextField, Description } from "@heroui/react";
import { VoiceInput } from "@/components/voice-input";
import { budgetPlan } from "@/lib/engine/budget";
import type { BriefRow, MatchView } from "@/lib/engine/queries";
import type { Spec } from "@/lib/engine/types";

type State = { brief: BriefRow; matches: MatchView[] };
const FORMATS = [{ id: "interview", label: "Interview" }, { id: "usability", label: "Usability test" }, { id: "sdk", label: "In-product SDK" }] as const;
const TAGS = ["specific", "honest", "articulate", "on-target", "fast", "vague", "off-topic"];
const STATUS_LABEL: Record<string, string> = { shortlisted: "Shortlisted", invited: "Invited", accepted: "In progress", declined: "Declined", timed_out: "Timed out", completed: "Feedback in", rated: "Rated" };
const STATUS_TONE: Record<string, string> = { invited: "bg-amber-tint text-amber-ink", accepted: "bg-cobalt-tint text-cobalt", completed: "bg-green-tint text-green-ink", rated: "bg-green-tint text-green-ink", declined: "bg-rose-tint text-rose-ink", timed_out: "bg-rose-tint text-rose-ink", shortlisted: "bg-subtle text-ink-2" };

async function call<T = Record<string, any>>(url: string, method: string, data?: unknown): Promise<{ ok: boolean; data: T & { error?: string; issues?: { message: string }[] } }> {
  try {
    const r = await fetch(url, { method, headers: { "content-type": "application/json" }, body: data === undefined ? undefined : JSON.stringify(data) });
    return { ok: r.ok, data: await r.json().catch(() => ({})) };
  } catch {
    return { ok: false, data: { error: "No connection. Please try again." } as never };
  }
}
const errText = (d: { error?: string; issues?: { message: string }[] }) => d.issues?.[0]?.message ?? d.error ?? "Something went wrong";
const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);

export function BriefView({ initial }: { initial: State }) {
  const [s, setS] = useState(initial);
  const [loadErr, setLoadErr] = useState("");
  const status = s.brief.status;

  const refresh = useCallback(async () => {
    const r = await call<State>(`/api/f/briefs/${s.brief.id}`, "GET");
    if (r.ok) { setS({ brief: r.data.brief, matches: r.data.matches }); setLoadErr(""); } else setLoadErr("Couldn't refresh. Retrying…");
  }, [s.brief.id]);

  // Poll while the engine works, and gently while a launched test is live.
  useEffect(() => {
    if (status !== "matching" && status !== "launched") return;
    const t = setInterval(refresh, status === "matching" ? 2500 : 10_000);
    return () => clearInterval(t);
  }, [status, refresh]);

  return (
    <div className="mx-auto flex max-w-[900px] flex-col gap-5 p-5">
      {loadErr && <p role="status" className="m-0 text-[13px] text-amber-ink">{loadErr}</p>}
      {status === "drafting" && <Draft s={s} setS={setS} refresh={refresh} />}
      {status === "confirmed" && <Retry s={s} refresh={refresh} />}
      {status === "matching" && <Matching />}
      {status === "shortlist" && <Shortlist s={s} setS={setS} refresh={refresh} />}
      {status === "launched" && <Board s={s} refresh={refresh} />}
    </div>
  );
}

// ---------- Drafting: follow-up + editable spec + budget plan ----------
function Draft({ s, setS, refresh }: { s: State; setS: (x: State) => void; refresh: () => Promise<void> }) {
  const b = s.brief;
  const [spec, setSpec] = useState<Spec>(b.spec);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [tried, setTried] = useState(false);
  const needsAnswer = !!b.followup && !b.followup_answer;

  const plan = useMemo(() => budgetPlan({ budget_eur: spec.budget.total_eur, reward_eur: spec.reward_eur, est_minutes: spec.est_minutes, desired_count: spec.tester_count }), [spec]);
  const missing = { budget: !spec.budget.total_eur, target: !spec.target.role.trim() && !spec.target.domain.trim(), goal: spec.goal.trim().length < 8 };
  const anyMissing = missing.budget || missing.target || missing.goal;
  const set = (f: (x: Spec) => Spec) => setSpec((x) => f(structuredClone(x)));
  const flag = (on: boolean) => (tried && on ? "ring-2 ring-rose rounded-xl" : "");
  const numOrNull = (v: string) => (v.trim() === "" || isNaN(Number(v)) ? null : Number(v));

  async function sendAnswer() {
    setBusy("answer"); setErr("");
    const r = await call<{ spec: Spec }>(`/api/f/briefs/${b.id}/answer`, "POST", { text: answer });
    setBusy("");
    if (!r.ok) return setErr(errText(r.data));
    setSpec(r.data.spec);
    await refresh();
  }
  async function confirm() {
    setTried(true);
    if (anyMissing) return setErr("Please fill in the highlighted fields first.");
    if (!plan.covers) return setErr("Your budget doesn't cover this many testers yet. Pick one of the options below or adjust the numbers.");
    setBusy("confirm"); setErr("");
    const saved = await call(`/api/f/briefs/${b.id}`, "PUT", { spec });
    if (!saved.ok) { setBusy(""); return setErr(errText(saved.data)); }
    const r = await call(`/api/f/briefs/${b.id}/confirm`, "POST");
    setBusy("");
    if (!r.ok) return setErr(errText(r.data));
    await refresh();
  }

  return (
    <>
      <div>
        <h2 className="m-0 text-[22px] font-extrabold tracking-tight">Check your target spec</h2>
        <p className="m-0 mt-1 text-[14px] text-mute">This is what we understood. Edit anything. Nothing is matched until you confirm.</p>
      </div>

      {needsAnswer && (
        <section className="flex flex-col gap-3 rounded-[18px] bg-cobalt-tint p-5">
          <div className="text-[13px] font-bold uppercase tracking-wide text-cobalt">One quick question</div>
          <p className="m-0 text-[16px] font-semibold">{b.followup}</p>
          <VoiceInput value={answer} onChange={setAnswer} label="Your answer" rows={3} />
          <Button isPending={busy === "answer"} isDisabled={answer.trim().length < 2} onPress={sendAnswer}>Answer</Button>
          <p className="m-0 text-[12.5px] text-mute">Prefer to fill it in yourself? Just edit the spec below, you don't have to answer.</p>
        </section>
      )}

      <section className="flex flex-col gap-4 rounded-[18px] bg-white p-5 shadow-card">
        <h3 className="m-0 text-[15px] font-bold">Product</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField value={spec.product.name} onChange={(v) => set((x) => { x.product.name = v; return x; })}><Label>Name</Label><Input maxLength={100} /></TextField>
          <TextField value={spec.product.url} onChange={(v) => set((x) => { x.product.url = v; return x; })}><Label>Link testers open</Label><Input placeholder="https://" maxLength={300} /><Description>Needed before you launch.</Description></TextField>
        </div>
        <TextField value={spec.product.what} onChange={(v) => set((x) => { x.product.what = v; return x; })}><Label>What it is</Label><TextArea rows={2} maxLength={600} /></TextField>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField value={spec.product.stage} onChange={(v) => set((x) => { x.product.stage = v; return x; })}><Label>Stage</Label><Input placeholder="beta" maxLength={60} /></TextField>
          <label className="flex flex-col gap-1 text-[14px] font-medium">Platform
            <select value={spec.product.platform} onChange={(e) => set((x) => { x.product.platform = e.target.value; return x; })} className="h-10 rounded-xl border border-line bg-white px-3 text-[14px] font-normal">
              {["web", "ios", "android", "desktop"].map((p) => <option key={p}>{p}</option>)}
            </select>
          </label>
        </div>

        <h3 className="m-0 mt-2 text-[15px] font-bold">Who should test it</h3>
        <div className={`grid gap-4 sm:grid-cols-2 ${flag(missing.target)}`}>
          <TextField value={spec.target.role} onChange={(v) => set((x) => { x.target.role = v; return x; })}><Label>Role</Label><Input placeholder="Freelance designer" maxLength={120} /></TextField>
          <TextField value={spec.target.domain} onChange={(v) => set((x) => { x.target.domain = v; return x; })}><Label>Domain</Label><Input placeholder="fintech" maxLength={80} /></TextField>
        </div>
        {tried && missing.target && <p className="m-0 -mt-2 text-[12.5px] text-rose-ink">Add a role or a domain.</p>}
        <TextField value={spec.target.behaviours.join("\n")} onChange={(v) => set((x) => { x.target.behaviours = lines(v); return x; })}><Label>Behaviours that matter (one per line)</Label><TextArea rows={3} placeholder={"sends international invoices\nuses Wise or Revolut today"} /></TextField>
        <TextField value={spec.target.exclusions.join(", ")} onChange={(v) => set((x) => { x.target.exclusions = v.split(",").map((t) => t.trim()).filter(Boolean); return x; })}><Label>Exclude people who work at (comma separated)</Label><Input placeholder="Competitor A, Competitor B" /></TextField>
        <div className={flag(missing.goal)}>
          <TextField value={spec.goal} onChange={(v) => set((x) => { x.goal = v; return x; })}><Label>What you want to learn</Label><TextArea rows={2} maxLength={600} /></TextField>
          {tried && missing.goal && <p className="m-0 mt-1 text-[12.5px] text-rose-ink">Say what you want to learn.</p>}
        </div>

        <h3 className="m-0 mt-2 text-[15px] font-bold">Budget and format</h3>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className={flag(missing.budget)}><TextField value={spec.budget.total_eur?.toString() ?? ""} onChange={(v) => set((x) => { x.budget.total_eur = numOrNull(v); return x; })}><Label>Total budget (€)</Label><Input inputMode="decimal" placeholder="200" /></TextField></div>
          <TextField value={spec.budget.timeline_days?.toString() ?? ""} onChange={(v) => set((x) => { const n = numOrNull(v); x.budget.timeline_days = n === null ? null : Math.round(n); return x; })}><Label>Results needed in (days)</Label><Input inputMode="numeric" placeholder="5" /></TextField>
          <TextField value={spec.est_minutes?.toString() ?? ""} onChange={(v) => set((x) => { const n = numOrNull(v); x.est_minutes = n === null ? null : Math.round(n); return x; })}><Label>Test length (minutes)</Label><Input inputMode="numeric" placeholder="20" /></TextField>
          <TextField value={spec.tester_count?.toString() ?? ""} onChange={(v) => set((x) => { const n = numOrNull(v); x.tester_count = n === null ? null : Math.round(n); return x; })}><Label>Number of testers</Label><Input inputMode="numeric" placeholder="10" /></TextField>
          <TextField value={spec.reward_eur?.toString() ?? ""} onChange={(v) => set((x) => { x.reward_eur = numOrNull(v); return x; })}><Label>Reward per tester (€)</Label><Input inputMode="decimal" placeholder={plan.reward_eur.toFixed(2)} /><Description>Left empty: about €0.20 per minute.</Description></TextField>
        </div>
        <div role="group" aria-label="Formats" className="flex flex-wrap gap-2">
          {FORMATS.map((f) => {
            const on = spec.formats.includes(f.id);
            return <button key={f.id} type="button" aria-pressed={on} onClick={() => set((x) => { x.formats = on ? x.formats.filter((y) => y !== f.id) : [...x.formats, f.id]; return x; })}
              className={`min-h-10 rounded-full border px-3.5 text-[13.5px] font-semibold ${on ? "border-ink bg-ink text-white" : "border-line bg-white"}`}>{f.label}</button>;
          })}
        </div>
      </section>

      <section className={`rounded-[18px] p-5 ${plan.covers && spec.budget.total_eur ? "bg-green-tint" : "bg-amber-tint"}`} aria-live="polite">
        {!spec.budget.total_eur ? <p className="m-0 text-[14px]">Add your budget to see how many testers it covers.</p> : plan.covers ? (
          <p className="m-0 text-[14px]"><b>€{spec.budget.total_eur} covers {plan.count} testers</b> at €{plan.reward_eur.toFixed(2)} each ({plan.est_minutes} min). We'll match <b>{plan.target}</b> for about <b>€{plan.total_eur.toFixed(2)}</b>. You pay testers directly after reviewing; Alpha holds no money.</p>
        ) : (
          <>
            <p className="m-0 text-[14px]"><b>Your budget doesn't cover {spec.tester_count} testers.</b> At €{plan.reward_eur.toFixed(2)} each, €{spec.budget.total_eur} pays for {plan.count}. Choose an option, we won't shrink it silently:</p>
            <div className="mt-3 flex flex-col gap-2">
              {plan.alternatives.map((a) => (
                <button key={a.kind} type="button" onClick={() => set((x) => { x.tester_count = a.count; x.reward_eur = a.reward_eur; x.est_minutes = a.est_minutes; return x; })} className="rounded-xl border border-line bg-white px-4 py-2.5 text-left text-[14px] font-semibold hover:border-ink">{a.text}</button>
              ))}
              {!plan.alternatives.length && <span className="text-[13px] text-mute">Raise the budget to at least €{plan.reward_eur.toFixed(2)} to test with one person.</span>}
            </div>
          </>
        )}
      </section>

      {err && <p role="alert" className="m-0 text-[13px] text-rose-ink">{err}</p>}
      <Button size="lg" isPending={busy === "confirm"} onPress={confirm}>Confirm spec and find testers</Button>
    </>
  );
}

function Retry({ s, refresh }: { s: State; refresh: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <section className="flex flex-col gap-3 rounded-[18px] bg-white p-5 shadow-card">
      <h2 className="m-0 text-[18px] font-bold">Matching didn't finish</h2>
      <p className="m-0 text-[14px] text-mute">{s.brief.match_error || "Something interrupted the search."} Your spec is saved.</p>
      <Button isPending={busy} onPress={async () => { setBusy(true); await call(`/api/f/briefs/${s.brief.id}/confirm`, "POST"); await refresh(); setBusy(false); }}>Try again</Button>
    </section>
  );
}

function Matching() {
  return (
    <section className="flex flex-col items-center gap-3 rounded-[18px] bg-white p-10 text-center shadow-card" role="status" aria-live="polite">
      <div className="size-9 animate-spin rounded-full border-[3px] border-line border-t-ink" aria-hidden />
      <h2 className="m-0 text-[18px] font-bold">Finding your testers</h2>
      <p className="m-0 max-w-[420px] text-[14px] text-mute">Checking who is eligible, scoring fit and asking AI to rank the best matches. This usually takes under a minute. You can leave this page.</p>
    </section>
  );
}

// ---------- Shortlist ----------
const PART_LABEL: Record<string, string> = { semantic: "Profile fit", behaviour: "Behaviours", quality: "Quality", availability: "Availability", responsiveness: "Responsiveness" };

function Shortlist({ s, setS, refresh }: { s: State; setS: (x: State) => void; refresh: () => Promise<void> }) {
  const b = s.brief;
  const spec = b.spec;
  const plan = budgetPlan({ budget_eur: spec.budget.total_eur, reward_eur: spec.reward_eur, est_minutes: spec.est_minutes, desired_count: spec.tester_count });
  const list = s.matches.filter((m) => m.status === "shortlisted");
  const approved = list.filter((m) => m.approved);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const saving = useRef(0);
  const invitedNow = Math.min(approved.length, plan.target);
  const cost = invitedNow * plan.reward_eur;

  async function toggle(id: string) {
    const next = list.map((m) => (m.id === id ? { ...m, approved: !m.approved } : m));
    setS({ ...s, matches: s.matches.map((m) => next.find((n) => n.id === m.id) ?? m) });
    const v = ++saving.current;
    const r = await call(`/api/f/briefs/${b.id}/shortlist`, "POST", { approved: next.filter((m) => m.approved).map((m) => m.id) });
    if (!r.ok && v === saving.current) { setErr(errText(r.data)); await refresh(); }
  }
  async function more() {
    setBusy("more"); setErr(""); setNote("");
    const r = await call<{ found: number; note: string }>(`/api/f/briefs/${b.id}/more`, "POST");
    setBusy("");
    r.ok ? setNote(`Found ${r.data.found} possible people outside Alpha. ${r.data.note}`) : setErr(errText(r.data));
  }
  async function launch() {
    setBusy("launch"); setErr("");
    const r = await call(`/api/f/briefs/${b.id}/launch`, "POST");
    setBusy("");
    r.ok ? await refresh() : setErr(errText(r.data));
  }
  async function edit() {
    setBusy("edit");
    await call(`/api/f/briefs/${b.id}`, "PUT", { spec, reopen: true });
    await refresh();
    setBusy("");
  }

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="m-0 text-[22px] font-extrabold tracking-tight">Your shortlist</h2>
          <p className="m-0 mt-1 text-[14px] text-mute">Best matches first. The top {plan.target} are ticked; the rest are backups we invite automatically if someone declines or runs out of time. Untick to swap.</p>
        </div>
        <Button variant="secondary" isPending={busy === "edit"} onPress={edit}>Edit spec and re-run</Button>
      </div>

      {b.thin_pool && (
        <section className="flex flex-col gap-2 rounded-[18px] bg-amber-tint p-4" role="status">
          <b className="text-[14px]">Only {list.length} {list.length === 1 ? "tester fits" : "testers fit"} right now, fewer than the {plan.target} you wanted.</b>
          <span className="text-[13.5px] text-ink-2">You can launch with these, loosen the spec, or search outside Alpha. Outside finds are queued for review; nobody is contacted automatically.</span>
          <div><Button variant="secondary" isPending={busy === "more"} onPress={more}>Find more testers</Button></div>
          {note && <p className="m-0 text-[13px] text-ink-2">{note}</p>}
        </section>
      )}

      {list.length === 0 ? (
        <section className="rounded-[18px] bg-white p-8 text-center shadow-card"><h3 className="m-0 text-[17px] font-bold">Nobody fits yet</h3><p className="mx-auto mt-1 max-w-[440px] text-[14px] text-mute">No active testers pass your filters. Loosen the spec (formats, exclusions) or find more testers outside Alpha.</p>
          <div className="mt-3 flex justify-center gap-2"><Button variant="secondary" onPress={edit}>Edit spec</Button><Button isPending={busy === "more"} onPress={more}>Find more testers</Button></div>{note && <p className="mt-2 text-[13px] text-ink-2">{note}</p>}</section>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {list.map((m) => <Card key={m.id} m={m} onToggle={() => toggle(m.id)} />)}
        </ul>
      )}

      <div className="sticky bottom-3 z-10 flex flex-col gap-2 rounded-[18px] bg-ink p-4 text-white shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-[14px]">
            <b>{invitedNow}</b> to invite · reward <b>€{plan.reward_eur.toFixed(2)}</b> ({Math.round(plan.reward_eur * 10)} credits) each · about <b>€{cost.toFixed(2)}</b> of your €{spec.budget.total_eur} budget
            <div className="text-[12.5px] text-white/70">No money moves through Alpha: you pay testers directly after you review their feedback.</div>
          </div>
          <Button variant="secondary" isPending={busy === "launch"} isDisabled={!approved.length} onPress={launch}>Launch and invite {invitedNow}</Button>
        </div>
        {!spec.product.url && <p className="m-0 text-[12.5px] text-amber">Add your product link first ("Edit spec and re-run"), testers need it.</p>}
        {err && <p role="alert" className="m-0 text-[13px] text-rose">{err}</p>}
      </div>
    </>
  );
}

function Card({ m, onToggle }: { m: MatchView; onToggle: () => void }) {
  const [open, setOpen] = useState(false);
  const slot = { core: "Core fit", adjacent: "Adjacent profile", new: "New tester" }[m.slot] ?? m.slot;
  return (
    <li className={`rounded-[18px] bg-white p-4 shadow-card ${m.approved ? "" : "opacity-80"}`}>
      <div className="flex items-start gap-3">
        <input type="checkbox" checked={m.approved} onChange={onToggle} aria-label={`Invite ${m.first_name}`} className="mt-1.5 size-5 accent-[#2d5bff]" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold">{m.first_name}</span>
            <span className="text-[13.5px] text-mute">{[m.role, m.company].filter(Boolean).join(" at ")}</span>
          </div>
          <div className="mt-1 flex flex-wrap gap-1.5 text-[12px]">
            {m.domains.map((d) => <span key={d} className="rounded-full bg-subtle px-2 py-0.5 font-semibold text-ink-2">{d}</span>)}
            <span className="rounded-full bg-cobalt-tint px-2 py-0.5 font-semibold text-cobalt">{slot}</span>
            <span className={`rounded-full px-2 py-0.5 font-semibold ${m.quality !== null ? "bg-green-tint text-green-ink" : "bg-subtle text-ink-2"}`}>{m.quality !== null ? `Quality ${m.quality}` : m.sample_score ? `Sample task ${m.sample_score}/5` : "New"}</span>
          </div>
          <p className="m-0 mt-2 text-[14px]">{m.reason}</p>
          {m.risk && <p className="m-0 mt-1 text-[13px] font-semibold text-amber-ink">⚠ {m.risk}</p>}
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="mt-2 text-[12.5px] font-semibold text-mute hover:text-ink">{open ? "Hide" : "Why this score"}</button>
          {open && (
            <div className="mt-2 grid gap-1.5">
              {Object.entries(m.breakdown).map(([k, v]) => (
                <div key={k} className="flex items-center gap-2 text-[12.5px]"><span className="w-28 text-mute">{PART_LABEL[k] ?? k}</span><span className="h-1.5 flex-1 overflow-hidden rounded-full bg-line"><span className="block h-full bg-cobalt" style={{ width: `${Math.round(v * 100)}%` }} /></span><span className="num w-8 text-right">{Math.round(v * 100)}</span></div>
              ))}
            </div>
          )}
        </div>
        <div className="text-right"><div className="num text-[26px] font-extrabold leading-none">{m.score}</div><div className="text-[11px] text-mute">match</div></div>
      </div>
    </li>
  );
}

// ---------- Live board ----------
function Board({ s, refresh }: { s: State; refresh: () => Promise<void> }) {
  const ms = s.matches.filter((m) => m.status !== "shortlisted");
  const count = (...st: string[]) => ms.filter((m) => st.includes(m.status)).length;
  const plan = budgetPlan({ budget_eur: s.brief.spec.budget.total_eur, reward_eur: s.brief.spec.reward_eur, est_minutes: s.brief.spec.est_minutes, desired_count: s.brief.spec.tester_count });
  const cells: [string, number][] = [["Invited", ms.length], ["Accepted", count("accepted", "completed", "rated")], ["Declined", count("declined", "timed_out")], ["In progress", count("accepted")], ["Completed", count("completed", "rated")]];
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="m-0 text-[22px] font-extrabold tracking-tight">Live test board</h2><p className="m-0 mt-1 text-[14px] text-mute">Target {plan.target} testers · €{plan.reward_eur.toFixed(2)} each. Declines and no-shows are replaced automatically from your backups.</p></div>
        {s.brief.test_id && <Link href={`/f/tests/${s.brief.test_id}`} className="link text-[14px] font-semibold">Open test details</Link>}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {cells.map(([l, n]) => <div key={l} className="rounded-[16px] bg-white p-3.5 shadow-card"><div className="text-[12.5px] text-mute">{l}</div><div className="num text-[26px] font-extrabold">{n}</div></div>)}
      </div>
      {s.brief.thin_pool && <p className="m-0 rounded-xl bg-amber-tint px-4 py-2.5 text-[13.5px]">The backup list ran out, so open slots can't be refilled automatically. Add more testers from the shortlist screen's "Find more testers".</p>}
      {ms.length === 0 ? <p className="text-[14px] text-mute">No invitations yet.</p> : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">{ms.map((m) => <Row key={m.id} m={m} refresh={refresh} />)}</ul>
      )}
    </>
  );
}

function Row({ m, refresh }: { m: MatchView; refresh: () => Promise<void> }) {
  const [rating, setRating] = useState(m.rating?.rating ?? 0);
  const [tags, setTags] = useState<string[]>(m.rating?.tags ?? []);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const canRate = m.status === "completed" || m.status === "rated";
  async function save() {
    setBusy("rate"); setErr("");
    const r = await call(`/api/f/matches/${m.id}/rate`, "POST", { rating, tags, note: "" });
    setBusy("");
    r.ok ? await refresh() : setErr(errText(r.data));
  }
  async function pilot() {
    setBusy("pilot"); setErr("");
    const r = await call(`/api/f/matches/${m.id}/pilot`, "POST");
    setBusy("");
    r.ok ? await refresh() : setErr(errText(r.data));
  }
  return (
    <li className="rounded-[18px] bg-white p-4 shadow-card">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-bold">{m.first_name}</span>
        <span className="text-[13.5px] text-mute">{[m.role, m.company].filter(Boolean).join(" at ")}</span>
        <span className={`ml-auto rounded-full px-3 py-1 text-[12.5px] font-semibold ${STATUS_TONE[m.status] ?? "bg-subtle"}`}>{STATUS_LABEL[m.status] ?? m.status}</span>
      </div>
      {m.status === "declined" && m.decline_reason && <p className="m-0 mt-1 text-[13px] text-mute">Reason: {m.decline_reason}</p>}
      {m.feedback && (
        <div className="mt-3 rounded-xl bg-subtle p-3 text-[14px]">
          <div className="mb-1 flex items-center gap-2 text-[12.5px] text-mute"><span>Feedback</span><span className="num font-semibold text-ink">AI insight score {m.feedback.score.toFixed(1)}/10</span>{m.session_id && <Link href={`/f/sessions/${m.session_id}`} className="link ml-auto font-semibold">Open recording and details</Link>}</div>
          <p className="m-0 whitespace-pre-wrap">{m.feedback.text || "Voice feedback: open the session to read the transcript."}</p>
        </div>
      )}
      {canRate && (
        <div className="mt-3 flex flex-col gap-2">
          <div role="group" aria-label="Rating" className="flex items-center gap-1">
            <span className="mr-2 text-[13px] font-semibold">Rate this tester</span>
            {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-label={`${n} star${n > 1 ? "s" : ""}`} aria-pressed={rating === n} onClick={() => setRating(n)} className={`size-9 rounded-full text-[18px] ${n <= rating ? "bg-amber text-white" : "bg-subtle text-faint"}`}>★</button>)}
          </div>
          <div className="flex flex-wrap gap-1.5">{TAGS.map((t) => { const on = tags.includes(t); return <button key={t} type="button" aria-pressed={on} onClick={() => setTags(on ? tags.filter((x) => x !== t) : [...tags, t].slice(0, 5))} className={`rounded-full border px-2.5 py-1 text-[12.5px] font-semibold ${on ? "border-ink bg-ink text-white" : "border-line"}`}>{t}</button>; })}</div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" isPending={busy === "rate"} isDisabled={!rating} onPress={save}>{m.rating ? "Update rating" : "Save rating"}</Button>
            {m.rating && (m.rating.pilot_status === "none" || m.rating.pilot_status === "declined") && <Button variant="secondary" isPending={busy === "pilot"} onPress={pilot}>Offer design pilot</Button>}
            {m.rating?.pilot_status === "offered" && <span className="text-[13px] font-semibold text-cobalt">Design pilot offered, waiting for their answer</span>}
            {m.rating?.pilot_status === "accepted" && <span className="text-[13px] font-semibold text-green-ink">Design pilot accepted</span>}
            {m.rating?.pilot_status === "declined" && <span className="text-[13px] text-mute">Design pilot declined</span>}
          </div>
          {err && <p role="alert" className="m-0 text-[13px] text-rose-ink">{err}</p>}
        </div>
      )}
    </li>
  );
}
