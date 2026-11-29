"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@heroui/react";

export type Milestone = { name: string; label: string; events: number; users: number; first_seen: string; last_seen: string; offset_s: number };
export type DetectedExperiment = { key: string; variants: string[]; goal: string | null; status: string; created_at: string; exposures: number; conversions: number };
type SdkState = { sdk_key: string; host: string; milestones: Milestone[] | null; experiments: DetectedExperiment[] };

const ago = (iso: string) => {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  return s < 60 ? "just now" : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} d ago`;
};

function Copy({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" onClick={async () => { await navigator.clipboard?.writeText(text).catch(() => {}); setDone(true); setTimeout(() => setDone(false), 1500); }}
      className="shrink-0 rounded-lg bg-white/10 px-2.5 py-1 text-[11.5px] font-semibold text-white hover:bg-white/20">{done ? "Copied ✓" : label}</button>
  );
}
function Code({ title, code }: { title: string; code: string }) {
  return (
    <div className="overflow-hidden rounded-[12px] bg-ink">
      <div className="flex items-center gap-2 border-b border-white/10 px-3 py-1.5"><span className="flex-1 text-[11.5px] font-semibold text-white/60">{title}</span><Copy text={code} /></div>
      <pre className="m-0 overflow-x-auto px-3 py-2.5 font-mono text-[12px] leading-relaxed text-white"><code>{code}</code></pre>
    </div>
  );
}

/**
 * Live "Connect your SDK" panel (D32). Polls the product's detected stages and A/B tests; new ones pop in.
 * The founder adds detected stages to the test with one click.
 */
export function SdkConnect({ productId, productName, added, onAdd, onAddAll }: {
  productId: string; productName: string; added: Set<string>; onAdd: (m: Milestone) => void; onAddAll: (ms: Milestone[]) => void;
}) {
  const [st, setSt] = useState<SdkState | null>(null);
  const [err, setErr] = useState(false);
  const [showInstall, setShowInstall] = useState<boolean | null>(null);
  const seen = useRef<Set<string> | null>(null);
  const autoOpen = useRef(false);
  const [fresh, setFresh] = useState<Set<string>>(new Set());

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (document.visibilityState === "visible") {
        try {
          const r = await fetch(`/api/f/products/${productId}/sdk`, { cache: "no-store" });
          if (!r.ok) throw new Error();
          const j = (await r.json()) as SdkState;
          if (!alive) return;
          const names = [...(j.milestones ?? []).map((m) => `s:${m.name}`), ...j.experiments.map((e) => `x:${e.key}`)];
          if (seen.current) {
            const now = names.filter((n) => !seen.current!.has(n));
            if (now.length) {
              setFresh((f) => new Set([...f, ...now]));
              setTimeout(() => alive && setFresh((f) => new Set([...f].filter((n) => !now.includes(n)))), 6000);
            }
          }
          seen.current = new Set(names);
          setSt(j); setErr(false);
          const has = !!(j.milestones?.length || j.experiments.length);
          // Setup code shows until the first event arrives, then folds away on its own (unless the founder opened it).
          if (has && autoOpen.current) { autoOpen.current = false; setShowInstall(false); }
          else setShowInstall((v) => (v === null ? !has : v));
          if (!has) autoOpen.current = true;
        } catch { if (alive) setErr(true); }
      }
      timer = setTimeout(tick, 2500);
    };
    tick();
    return () => { alive = false; clearTimeout(timer); };
  }, [productId]);

  const ms = st?.milestones ?? [];
  const exps = st?.experiments ?? [];
  const connected = ms.length > 0 || exps.length > 0;
  const lastEvent = [...ms.map((m) => m.last_seen)].sort().at(-1);
  const notAdded = ms.filter((m) => !added.has(m.name));
  const scriptTag = st ? `<script src="${st.host}/sdk.js" data-key="${st.sdk_key}" defer></script>` : "";
  const stepCode = `// at each milestone a new user reaches\nalpha.step('signed_up')\nalpha.step('imported_note')\n\n// an A/B test: sticky per user, goal = a stage\nconst v = await alpha.variant('share_button', ['A', 'B'], { goal: 'shared_note' })`;
  const aiPrompt = st ? `Add the Alpha SDK to ${productName}. Put this in the main HTML head: ${scriptTag}\nThen call alpha.step('<snake_case_name>') once at each key milestone a new user reaches (sign-up, first core action, the moment they get value, coming back). For any UI we want to A/B test, use: const v = await alpha.variant('<name>', ['A','B'], { goal: '<milestone>' }). Don't change anything else.` : "";

  return (
    <section aria-label="Stages from your SDK" className="rounded-[18px] border border-line bg-subtle p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="m-0 flex-1 text-[14.5px] font-bold">Stages from your SDK</h3>
        {connected ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-green-tint px-2.5 py-1 text-[12px] font-semibold text-green-ink"><span className="h-2 w-2 rounded-full bg-green" />Connected{lastEvent ? ` · last event ${ago(lastEvent)}` : ""}</span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[12px] font-semibold text-mute shadow-sm"><span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-cobalt opacity-60" /><span className="relative inline-flex h-2 w-2 rounded-full bg-cobalt" /></span>Waiting for the first event…</span>
        )}
        {connected && <button type="button" className="link text-[12.5px] font-semibold" onClick={() => { autoOpen.current = false; setShowInstall((v) => !v); }}>{showInstall ? "Hide setup" : "Setup code"}</button>}
      </div>
      <p className="mb-3 mt-1 text-[13px] text-mute">Add two lines to {productName || "your product"}. Every <code className="font-mono text-[12px]">alpha.step()</code> it sends shows up here as a stage, and every <code className="font-mono text-[12px]">alpha.variant()</code> becomes an A/B test, with analytics for both.</p>

      {showInstall && st && (
        <div className="mb-3 grid gap-2.5">
          <Code title="1 · In your HTML <head>" code={scriptTag} />
          <Code title="2 · In your code" code={stepCode} />
          <div className="flex flex-wrap items-center gap-2 rounded-[12px] bg-cobalt-tint px-3 py-2 text-[12.5px] text-ink-2">
            <span className="flex-1">Using Claude Code or Cursor? Paste this prompt and it adds the SDK for you.</span>
            <button type="button" onClick={() => navigator.clipboard?.writeText(aiPrompt).catch(() => {})} className="rounded-lg bg-white px-2.5 py-1 font-semibold text-cobalt shadow-sm hover:bg-subtle">Copy AI prompt</button>
          </div>
        </div>
      )}
      {err && !st && <p className="m-0 text-[12.5px] text-rose-ink">Couldn&apos;t reach Alpha. Retrying…</p>}
      {st && st.milestones === null && <p className="m-0 text-[12.5px] text-mute">Analytics are briefly unavailable; detected stages will appear when they’re back.</p>}

      {ms.length > 0 && (
        <>
          <div className="mb-1.5 mt-1 flex items-center justify-between gap-2">
            <span className="text-[11.5px] font-bold uppercase tracking-wide text-mute">Detected stages · in the order users reach them</span>
            {notAdded.length > 1 && <Button size="sm" onPress={() => onAddAll(notAdded)}>Add all {notAdded.length}</Button>}
          </div>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {ms.map((m) => {
              const isNew = fresh.has(`s:${m.name}`);
              const isAdded = added.has(m.name);
              return (
                <li key={m.name} className={`flex items-center gap-3 rounded-[12px] bg-white px-3 py-2 shadow-sm transition-all duration-500 ${isNew ? "ring-2 ring-cobalt [animation:pop_.5s_ease-out]" : ""}`}>
                  <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${isNew ? "bg-cobalt" : "bg-green"}`} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-semibold">{m.label}</span>
                      <code className="font-mono text-[11.5px] text-mute">alpha.step(&apos;{m.name}&apos;)</code>
                      {isNew && <span className="rounded-full bg-cobalt px-1.5 py-px text-[10px] font-bold uppercase text-white">New</span>}
                    </div>
                    <div className="num text-[11.5px] text-mute">{m.users} {m.users === 1 ? "user" : "users"} · {m.events} events · last {ago(m.last_seen)}</div>
                  </div>
                  {isAdded ? <span className="text-[12.5px] font-semibold text-green-ink">Added ✓</span> : <Button size="sm" variant="outline" onPress={() => onAdd(m)}>+ Add</Button>}
                </li>
              );
            })}
          </ul>
        </>
      )}

      {exps.length > 0 && (
        <div className="mt-3">
          <div className="mb-1.5 text-[11.5px] font-bold uppercase tracking-wide text-mute">Detected A/B tests</div>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {exps.map((e) => (
              <li key={e.key} className={`flex flex-wrap items-center gap-3 rounded-[12px] bg-white px-3 py-2 shadow-sm ${fresh.has(`x:${e.key}`) ? "ring-2 ring-cobalt" : ""}`}>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2"><span className="font-semibold">{e.key.replace(/_/g, " ")}</span><code className="font-mono text-[11.5px] text-mute">{e.variants.join(" / ")}{e.goal ? ` → ${e.goal}` : ""}</code></div>
                  <div className="num text-[11.5px] text-mute">{e.exposures} users saw it · {e.conversions} reached the goal</div>
                </div>
                <Link href={`/f/ab?product=${productId}#${e.key}`} className="link text-[12.5px] font-semibold">Results →</Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
