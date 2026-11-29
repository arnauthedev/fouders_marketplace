"use client";
import { useState } from "react";
import { Button, Input, Label, TextArea, TextField } from "@heroui/react";
import type { Candidate } from "@/lib/sourcing";

type Cand = Candidate;
type Initial = { id: string; product: string; prompt: string; persona: { summary: string }; queries: string[]; candidates: Cand[] } | null;
type Draft = { subject: string; body: string; note?: string; link?: string };

async function api<T>(path: string, data: unknown): Promise<{ ok: boolean; data: T & { error?: string } }> {
  const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
  return { ok: r.ok, data: await r.json().catch(() => ({})) };
}

export function Console({ initial, defaultOffer }: { initial: Initial; defaultOffer: string }) {
  const [product, setProduct] = useState(initial?.product ?? "");
  const [prompt, setPrompt] = useState(initial?.prompt ?? "");
  const [offer, setOffer] = useState(defaultOffer);
  const [persona, setPersona] = useState(initial?.persona.summary ?? "");
  const [queries, setQueries] = useState<string[]>(initial?.queries ?? []);
  const [cands, setCands] = useState<Cand[]>(initial?.candidates ?? []);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => Object.fromEntries((initial?.candidates ?? []).filter((c) => c.draft_body).map((c) => [c.id, { subject: c.draft_subject, body: c.draft_body }])));
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");

  async function search() {
    setBusy("search"); setMsg("");
    const { ok, data } = await api<{ persona: { summary: string }; queries: string[]; candidates: Cand[] }>("/api/admin/sourcing/search", { product, prompt });
    setBusy("");
    if (!ok) return setMsg(data.error ?? "Search failed. Try again.");
    setPersona(data.persona.summary); setQueries(data.queries); setCands(data.candidates); setPicked(new Set()); setDrafts({});
    if (!data.candidates.length) setMsg("No people found. Try describing the persona differently.");
  }
  async function draft() {
    setBusy("draft"); setMsg("");
    const { ok, data } = await api<{ drafts: { id: string; subject: string; body: string; error?: string }[] }>("/api/admin/sourcing/draft", { ids: [...picked], offer });
    setBusy("");
    if (!ok) return setMsg(data.error ?? "Drafting failed.");
    setDrafts((d) => ({ ...d, ...Object.fromEntries(data.drafts.map((x) => [x.id, { subject: x.subject, body: x.body, note: x.error }])) }));
  }
  async function send(id: string) {
    const d = drafts[id];
    setBusy(id);
    const { ok, data } = await api<{ sent: boolean; dryRun?: boolean; reason?: string; link?: string }>("/api/admin/sourcing/send", { id, subject: d.subject, body: d.body });
    setBusy("");
    if (!ok) return setDrafts((x) => ({ ...x, [id]: { ...d, note: data.error ?? "Could not send" } }));
    setCands((cs) => cs.map((c) => (c.id === id ? { ...c, status: data.sent ? "emailed" : "approved" } : c)));
    setDrafts((x) => ({ ...x, [id]: { ...d, link: data.link, note: data.sent ? "Email sent." : `Not sent: ${data.reason}. Invite link below.` } }));
  }

  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const open = cands.filter((c) => c.status === "found" || c.status === "approved");

  return (
    <div className="min-h-dvh bg-page px-4 py-6">
      <div className="mx-auto flex max-w-[1100px] flex-col gap-5">
        <header className="flex items-center justify-between"><h1 className="m-0 text-[24px] font-extrabold tracking-tight">Sourcing</h1><nav className="flex gap-4 text-[14px] font-semibold"><a href="/admin/engine" className="link">Engine</a><a href="/admin/stats" className="link">Stats</a></nav></header>

        <section className="flex flex-col gap-4 rounded-[18px] bg-white p-5 shadow-card">
          <TextField value={product} onChange={setProduct}><Label>Product name</Label><Input placeholder="Noteflow" maxLength={100} /></TextField>
          <TextField value={prompt} onChange={setPrompt}><Label>Who do you need?</Label>
            <TextArea rows={4} maxLength={2000} placeholder="I'm a fintech founder building a cross-border payments app and need testers who frequently send cross-border payments to learn their biggest frictions." /></TextField>
          <Button isPending={busy === "search"} isDisabled={!product.trim() || prompt.trim().length < 20} onPress={search}>Find people</Button>
          {msg && <p role="alert" className="m-0 text-[13px] text-rose-ink">{msg}</p>}
          {persona && <div className="rounded-xl bg-subtle p-3 text-[13.5px]"><b>Persona:</b> {persona}<div className="mt-1 text-mute">Searched: {queries.join(" · ")}</div></div>}
        </section>

        {cands.length > 0 && (
          <section className="flex flex-col gap-3 rounded-[18px] bg-white p-5 shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="m-0 text-[16px] font-bold">{cands.length} candidates, best fit first</h2>
              <Button variant="secondary" isPending={busy === "draft"} isDisabled={!picked.size} onPress={draft}>Draft emails for {picked.size} selected</Button>
            </div>
            <TextField value={offer} onChange={setOffer}><Label>Offer line (used in drafts)</Label><Input maxLength={300} /></TextField>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-left text-[13.5px]">
                <thead><tr className="border-b border-line text-mute"><th className="py-2 pr-2" /><th className="pr-3">Fit</th><th className="pr-3">Person</th><th className="pr-3">Why</th><th className="pr-3">Email</th><th>Status</th></tr></thead>
                <tbody>
                  {cands.map((c) => (
                    <tr key={c.id} className="border-b border-line align-top">
                      <td className="py-2 pr-2"><input type="checkbox" aria-label={`Select ${c.name}`} disabled={!open.includes(c)} checked={picked.has(c.id)} onChange={() => toggle(c.id)} className="size-4" /></td>
                      <td className="num pr-3 font-bold">{c.fit_score}</td>
                      <td className="pr-3"><div className="font-semibold">{c.name}</div><div className="text-mute">{[c.role, c.company].filter(Boolean).join(" at ")}</div>
                        {c.linkedin_url && <a className="link" href={c.linkedin_url} target="_blank" rel="noopener noreferrer">LinkedIn</a>}</td>
                      <td className="max-w-[260px] pr-3 text-ink-2">{c.fit_reason}{c.found_via && <div><a className="link" href={c.found_via} target="_blank" rel="noopener noreferrer">source</a></div>}</td>
                      <td className="pr-3">{c.email ?? <span className="text-mute">none public</span>}</td>
                      <td>{c.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {cands.filter((c) => drafts[c.id]).map((c) => {
          const d = drafts[c.id];
          const done = c.status === "emailed";
          return (
            <section key={c.id} className="flex flex-col gap-3 rounded-[18px] bg-white p-5 shadow-card">
              <h3 className="m-0 text-[15px] font-bold">To: {c.name} {c.email ? `<${c.email}>` : "(no public email, share the link yourself)"}</h3>
              <TextField value={d.subject} onChange={(x) => setDrafts({ ...drafts, [c.id]: { ...d, subject: x } })} isDisabled={done}><Label>Subject</Label><Input maxLength={150} /></TextField>
              <TextField value={d.body} onChange={(x) => setDrafts({ ...drafts, [c.id]: { ...d, body: x } })} isDisabled={done}><Label>Message</Label><TextArea rows={7} maxLength={3000} /></TextField>
              <p className="m-0 text-[12.5px] text-mute">Added automatically: your invite link, how we found them, a one-click opt-out, and a note that there is at most one reminder.</p>
              {d.note && <p role="status" className="m-0 text-[13px] text-ink-2">{d.note}</p>}
              {d.link && <div className="break-all text-[13px]">Invite link: <a className="link" href={d.link}>{d.link}</a></div>}
              {!done && <Button isPending={busy === c.id} isDisabled={d.body.trim().length < 20} onPress={() => send(c.id)}>Approve{c.email ? " and send" : ""}</Button>}
            </section>
          );
        })}
      </div>
    </div>
  );
}
