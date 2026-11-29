"use client";
// Interactive founder charts (no chart library). One series = cobalt; rose only for struggles/drop-off.
// Every mark shows its exact values on hover AND keyboard focus; every chart has a "Table" view.
import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import world from "@/lib/geo/world.json";

// ---------------------------------------------------------------- tooltip layer
type TipRow = { label: string; value: ReactNode; tone?: "rose" | "cobalt" | "green" | "amber" };
type Tip = { x: number; y: number; title: string; rows: TipRow[] } | null;
const TipCtx = createContext<{ show: (el: Element, title: string, rows: TipRow[], e?: { clientX: number; clientY: number }) => void; hide: () => void } | null>(null);

function TipLayer({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<Tip>(null);
  const api = useMemo(() => ({
    show(el: Element, title: string, rows: TipRow[], e?: { clientX: number; clientY: number }) {
      const box = ref.current?.getBoundingClientRect();
      if (!box) return;
      const r = el.getBoundingClientRect();
      const x = (e ? e.clientX : r.left + r.width / 2) - box.left;
      const y = (e ? e.clientY : r.top) - box.top;
      setTip({ x, y, title, rows });
    },
    hide() { setTip(null); },
  }), []);
  const w = ref.current?.clientWidth ?? 600;
  return (
    <TipCtx.Provider value={api}>
      <div ref={ref} className={`relative ${className}`} onPointerLeave={() => setTip(null)}>
        {children}
        {tip && (
          <div role="status" className="pointer-events-none absolute z-20 min-w-[150px] max-w-[260px] rounded-xl bg-ink px-3 py-2 text-[12px] text-white shadow-lg"
            style={{ left: Math.min(Math.max(tip.x, 80), w - 80), top: tip.y, transform: "translate(-50%, calc(-100% - 10px))" }}>
            <div className="mb-1 font-semibold text-white/75">{tip.title}</div>
            {tip.rows.map((r, i) => (
              <div key={i} className="flex items-baseline justify-between gap-4">
                <span className="flex items-center gap-1.5 text-white/70">
                  {r.tone && <span className={`h-0.5 w-2.5 rounded ${r.tone === "rose" ? "bg-rose" : r.tone === "green" ? "bg-green" : r.tone === "amber" ? "bg-amber" : "bg-[#7f9dff]"}`} />}
                  {r.label}
                </span>
                <span className="num font-bold text-white">{r.value}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </TipCtx.Provider>
  );
}
function useTip() {
  const c = useContext(TipCtx);
  if (!c) throw new Error("TipLayer missing");
  return c;
}
/** Props that make any element a hover + focus target for the tooltip. */
function useMark() {
  const tip = useTip();
  return (title: string, rows: TipRow[]) => ({
    tabIndex: 0,
    "aria-label": `${title}: ${rows.map((r) => `${r.label} ${typeof r.value === "string" || typeof r.value === "number" ? r.value : ""}`).join(", ")}`,
    onPointerMove: (e: React.PointerEvent) => tip.show(e.currentTarget, title, rows, e),
    onFocus: (e: React.FocusEvent) => tip.show(e.currentTarget, title, rows),
    onBlur: () => tip.hide(),
  });
}

/** Chart / Table switch (the table is the accessible and exact view). */
function ChartFrame({ table, children, note }: { table: ReactNode; children: ReactNode; note?: ReactNode }) {
  const [view, setView] = useState<"chart" | "table">("chart");
  return (
    <div>
      <div className="mb-2 flex items-center gap-2">
        <div className="min-w-0 flex-1 text-[12.5px] text-mute">{note}</div>
        <div role="group" aria-label="View" className="inline-flex rounded-lg bg-page p-0.5 text-[11.5px] font-semibold">
          {(["chart", "table"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}
              className={`rounded-md px-2 py-0.5 capitalize ${view === v ? "bg-white text-ink shadow-sm" : "text-mute hover:text-ink"}`}>{v}</button>
          ))}
        </div>
      </div>
      {view === "chart" ? children : <div className="overflow-x-auto">{table}</div>}
    </div>
  );
}
function Table({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <table className="w-full border-collapse text-[13px]">
      <thead><tr>{head.map((h, i) => <th key={h} className={`border-b border-line py-1.5 text-[11px] font-bold uppercase tracking-wide text-mute ${i ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-page">{r.map((c, j) => <td key={j} className={`py-1.5 ${j ? "num text-right" : ""}`}>{c}</td>)}</tr>)}</tbody>
    </table>
  );
}
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

// ---------------------------------------------------------------- funnel
export type FunnelStage = { key: string; label: string; n: number; struggled?: number; kind?: "start" | "step" | "end" };

export function FunnelViz({ stages }: { stages: FunnelStage[] }) {
  return (
    <TipLayer>
      <FunnelInner stages={stages} />
    </TipLayer>
  );
}
function FunnelInner({ stages }: { stages: FunnelStage[] }) {
  const mark = useMark();
  const top = Math.max(1, stages[0]?.n ?? 0, ...stages.map((s) => s.n));
  const base = stages[0]?.n ?? 0;
  const W = (n: number) => Math.max(4, (n / top) * 100);
  const biggestDrop = stages.slice(1).reduce((best, s, i) => {
    const d = stages[i].n - s.n;
    return d > best.d ? { d, i: i + 1 } : best;
  }, { d: 0, i: -1 });
  const table = (
    <Table head={["Stage", "Testers", "% of joined", "Dropped here", "Struggled"]}
      rows={stages.map((s, i) => [s.label, s.n, `${pct(s.n, base)}%`, i ? Math.max(0, stages[i - 1].n - s.n) : "—", s.struggled ?? "—"])} />
  );
  return (
    <ChartFrame table={table} note={biggestDrop.i > 0 ? <>Biggest drop: <b className="text-rose-ink">−{biggestDrop.d}</b> before “{stages[biggestDrop.i].label}”</> : "Hover a stage for exact numbers"}>
      <ol className="m-0 list-none p-0">
        {stages.map((s, i) => {
          const prev = i ? stages[i - 1] : null;
          const drop = prev ? prev.n - s.n : 0;
          const rows: TipRow[] = [
            { label: "Reached", value: s.n, tone: "cobalt" },
            { label: "Of everyone who joined", value: `${pct(s.n, base)}%` },
            ...(prev ? [{ label: `From “${prev.label.slice(0, 18)}”`, value: `${pct(s.n, prev.n)}%` }, { label: "Dropped before this", value: Math.max(0, drop), tone: "rose" as const }] : []),
            ...(s.struggled ? [{ label: "Struggled here", value: s.struggled, tone: "rose" as const }] : []),
          ];
          const nextW = i < stages.length - 1 ? W(stages[i + 1].n) : null;
          return (
            <li key={s.key} className="grid grid-cols-[minmax(110px,30%)_1fr_86px] items-center gap-3">
              <div className="min-w-0 py-1 text-right">
                <div className="line-clamp-2 text-[12.5px] font-semibold leading-tight text-ink-2" title={s.label}>{s.label}</div>
              </div>
              <div className="relative">
                <div {...mark(s.label, rows)} className="group mx-auto flex h-9 cursor-default items-center justify-center rounded-[6px] bg-cobalt outline-none transition-[filter] hover:brightness-110 focus-visible:ring-2 focus-visible:ring-ink"
                  style={{ width: `${W(s.n)}%`, opacity: s.kind === "start" ? 0.55 : s.kind === "end" ? 0.8 : 1 }}>
                  {W(s.n) > 14 && <span className="num text-[12.5px] font-bold text-white">{s.n}</span>}
                </div>
                {nextW !== null && (
                  <div aria-hidden className="h-3 bg-cobalt/15" style={{ clipPath: `polygon(${50 - W(s.n) / 2}% 0, ${50 + W(s.n) / 2}% 0, ${50 + nextW / 2}% 100%, ${50 - nextW / 2}% 100%)` }} />
                )}
              </div>
              <div className="py-1 text-[12px] leading-tight">
                <div className="num font-bold text-ink">{pct(s.n, base)}%</div>
                <div className="num text-mute">
                  {prev && drop > 0 ? <span className="text-rose-ink">−{drop}</span> : prev ? "±0" : "start"}
                  {s.struggled ? <span className="ml-1.5 text-rose-ink">· {s.struggled} stuck</span> : null}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </ChartFrame>
  );
}

// ---------------------------------------------------------------- geography map
export type GeoRow = { country: string; n: number; finished: number; avg_insight: number | null };
type Loc = { id: string; name: string; d: string; box: number[] };
const LOCS = (world as { locations: Loc[] }).locations;
const RAMP = ["#dce5ff", "#b3c6ff", "#7f9dff", "#4f74ff", "#2d5bff", "#1a3fcc"];
const VIEWS = { europe: "392 196 214 190", world: "0 40 1010 560" } as const;
const regionName = (() => {
  let dn: Intl.DisplayNames | null = null;
  try { dn = new Intl.DisplayNames(["en"], { type: "region" }); } catch {}
  return (code: string) => (code === "··" ? "Unknown" : (dn?.of(code) ?? code));
})();

export function GeoMap({ rows, metric = "testers" }: { rows: GeoRow[]; metric?: "testers" | "insight" }) {
  const known = rows.filter((r) => r.country !== "··");
  const outsideEurope = known.some((r) => {
    const b = LOCS.find((l) => l.id === r.country)?.box;
    if (!b) return false;
    const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2; // centre, so far-off islands (Azores, Svalbard) don't count
    return cx < 400 || cx > 600 || cy < 200 || cy > 382;
  });
  const [view, setView] = useState<keyof typeof VIEWS>(outsideEurope ? "world" : "europe");
  const total = rows.reduce((a, r) => a + r.n, 0);
  const table = <Table head={["Country", "Testers", "Share", "Finished", "Avg insight"]} rows={rows.map((r) => [regionName(r.country), r.n, `${pct(r.n, total)}%`, r.finished, r.avg_insight ?? "—"])} />;
  return (
    <TipLayer>
      <ChartFrame table={table} note={
        <span className="inline-flex rounded-lg bg-page p-0.5 text-[11.5px] font-semibold" role="group" aria-label="Map area">
          {(["europe", "world"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}
              className={`rounded-md px-2 py-0.5 capitalize ${view === v ? "bg-white text-ink shadow-sm" : "text-mute hover:text-ink"}`}>{v}</button>
          ))}
        </span>
      }>
        <GeoInner rows={rows} total={total} viewBox={VIEWS[view]} metric={metric} />
      </ChartFrame>
    </TipLayer>
  );
}
function GeoInner({ rows, total, viewBox, metric }: { rows: GeoRow[]; total: number; viewBox: string; metric: "testers" | "insight" }) {
  const mark = useMark();
  const val = (r: GeoRow) => (metric === "insight" ? r.avg_insight ?? 0 : r.n);
  const by = new Map(rows.map((r) => [r.country, r]));
  const max = metric === "insight" ? 10 : Math.max(1, ...rows.map((r) => r.n));
  const fill = (n: number) => (metric === "insight" && !n ? "#d4d4d8" : RAMP[Math.min(RAMP.length - 1, Math.floor((n / max) * (RAMP.length - 1e-9)))]);
  const ranked = [...rows].sort((a, b) => val(b) - val(a) || b.n - a.n).slice(0, 6);
  const shown = (r: GeoRow) => (metric === "insight" ? (r.avg_insight == null ? "—" : r.avg_insight.toFixed(1)) : r.n);
  const unknown = by.get("··");
  const rowsFor = (r: GeoRow): TipRow[] => [
    { label: "Testers", value: `${r.n} · ${pct(r.n, total)}%`, tone: "cobalt" },
    { label: "Finished", value: `${r.finished} of ${r.n}`, tone: "green" },
    { label: "Avg insight", value: r.avg_insight ?? "—" },
  ];
  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_200px]">
      <svg viewBox={viewBox} className="h-auto max-h-[380px] w-full rounded-[14px] bg-subtle" role="img" aria-label={`Testers by country: ${rows.map((r) => `${regionName(r.country)} ${r.n}`).join(", ")}`}>
        {LOCS.map((l) => {
          const r = by.get(l.id);
          if (!r) return <path key={l.id} d={l.d} fill="#e9eaee" stroke="#ffffff" strokeWidth={0.4} />;
          return (
            <path key={l.id} d={l.d} fill={fill(val(r))} stroke="#ffffff" strokeWidth={0.5}
              className="cursor-default outline-none transition-[filter] hover:brightness-90 focus-visible:stroke-ink focus-visible:[stroke-width:1.2]"
              {...mark(l.name, rowsFor(r))} />
          );
        })}
      </svg>
      <div className="flex flex-col gap-2">
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {ranked.map((r) => (
            <li key={r.country} {...mark(regionName(r.country), rowsFor(r))} className="cursor-default rounded-lg px-1.5 py-1 outline-none hover:bg-page focus-visible:ring-2 focus-visible:ring-ink">
              <div className="flex items-baseline justify-between gap-2 text-[12.5px]"><span className="truncate">{regionName(r.country)}</span><span className="num font-bold">{shown(r)}</span></div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-page"><div className="h-full rounded-full" style={{ width: `${pct(val(r), max)}%`, background: fill(val(r)) }} /></div>
            </li>
          ))}
        </ul>
        {rows.length > 6 && <p className="m-0 text-[11.5px] text-mute">+{rows.length - 6} more countries (see Table)</p>}
        {unknown && <p className="m-0 text-[11.5px] text-mute">{unknown.n} with unknown country</p>}
        <div className="mt-auto">
          <div className="flex h-2 overflow-hidden rounded-full" aria-hidden>{RAMP.map((c) => <span key={c} className="flex-1" style={{ background: c }} />)}</div>
          <div className="num mt-1 flex justify-between text-[10.5px] text-faint"><span>{metric === "insight" ? "0" : "1"}</span><span>{metric === "insight" ? "10 avg insight" : `${max} testers`}</span></div>
          {metric === "insight" && <div className="mt-1 flex items-center gap-1.5 text-[10.5px] text-faint"><span className="h-2 w-3 rounded-sm bg-[#d4d4d8]" />testers, no feedback yet</div>}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- heatmap (weekday × 3 h)
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const BUCKETS = ["0–3", "3–6", "6–9", "9–12", "12–15", "15–18", "18–21", "21–24"];
export function HeatmapViz({ grid }: { grid: number[][] }) {
  return <TipLayer><HeatInner grid={grid} /></TipLayer>;
}
function HeatInner({ grid }: { grid: number[][] }) {
  const mark = useMark();
  const max = Math.max(1, ...grid.flat());
  const total = grid.flat().reduce((a, b) => a + b, 0);
  let best = { d: 0, h: 0, n: 0 };
  grid.forEach((row, d) => row.forEach((n, h) => { if (n > best.n) best = { d, h, n }; }));
  const table = <Table head={["Day", ...BUCKETS]} rows={grid.map((row, d) => [DAYS[d], ...row])} />;
  return (
    <ChartFrame table={table} note={best.n ? <>Peak <b className="text-ink">{DAYS[best.d]} {BUCKETS[best.h]}</b> · Berlin time</> : "No sessions yet"}>
      <div className="grid grid-cols-[34px_repeat(8,minmax(0,1fr))] gap-1">
        <span />
        {BUCKETS.map((b) => <span key={b} className="num text-center text-[10px] text-faint">{b}</span>)}
        {grid.map((row, d) => (
          <div key={d} className="contents">
            <span className="text-[11px] leading-6 text-mute">{DAYS[d]}</span>
            {row.map((n, h) => (
              <span key={h} {...mark(`${DAYS[d]} ${BUCKETS[h]} h`, [{ label: "Sessions", value: n, tone: "cobalt" }, { label: "Share of all", value: `${pct(n, total)}%` }])}
                className="h-6 cursor-default rounded-[5px] outline-none hover:ring-2 hover:ring-ink/30 focus-visible:ring-2 focus-visible:ring-ink"
                style={{ background: n ? `rgba(45,91,255,${(0.15 + 0.85 * (n / max)).toFixed(2)})` : "#f4f4f5" }} />
            ))}
          </div>
        ))}
      </div>
    </ChartFrame>
  );
}

// ---------------------------------------------------------------- meter list (skills, devices…)
export function MeterList({ items, total, unit = "testers", max = 8, note }: { items: { label: string; n: number }[]; total: number; unit?: string; max?: number; note?: ReactNode }) {
  return <TipLayer><MeterInner items={items} total={total} unit={unit} max={max} note={note} /></TipLayer>;
}
function MeterInner({ items, total, unit, max, note }: { items: { label: string; n: number }[]; total: number; unit: string; max: number; note?: ReactNode }) {
  const mark = useMark();
  const sorted = [...items].sort((a, b) => b.n - a.n);
  const shown = sorted.slice(0, max);
  const rest = sorted.slice(max);
  const list = rest.length ? [...shown, { label: `Other (${rest.length})`, n: rest.reduce((a, r) => a + r.n, 0) }] : shown;
  const top = Math.max(1, ...list.map((r) => r.n));
  const table = <Table head={["", unit, `% of ${total}`]} rows={sorted.map((r) => [r.label, r.n, `${pct(r.n, total)}%`])} />;
  return (
    <ChartFrame table={table} note={note}>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {list.map((r) => (
          <li key={r.label} {...mark(r.label, [{ label: unit[0].toUpperCase() + unit.slice(1), value: r.n, tone: "cobalt" }, { label: `Of all ${total}`, value: `${pct(r.n, total)}%` }])}
            className="grid cursor-default grid-cols-[minmax(80px,38%)_1fr_44px] items-center gap-2.5 rounded-lg px-1 py-1 outline-none hover:bg-page focus-visible:ring-2 focus-visible:ring-ink">
            <span className="truncate text-[12.5px] text-ink-2">{r.label}</span>
            <span className="h-2.5 overflow-hidden rounded-full bg-page"><span className="block h-full rounded-full bg-cobalt" style={{ width: `${(r.n / top) * 100}%` }} /></span>
            <span className="num text-right text-[12.5px] font-bold">{r.n}</span>
          </li>
        ))}
      </ul>
    </ChartFrame>
  );
}

// ---------------------------------------------------------------- column chart (ordered categories: days, score buckets)
export function ColumnChart({ items, unit = "sessions", note }: { items: { label: string; n: number }[]; unit?: string; note?: ReactNode }) {
  return <TipLayer><ColumnInner items={items} unit={unit} note={note} /></TipLayer>;
}
function ColumnInner({ items, unit, note }: { items: { label: string; n: number }[]; unit: string; note?: ReactNode }) {
  const mark = useMark();
  const top = Math.max(1, ...items.map((r) => r.n));
  const total = items.reduce((a, r) => a + r.n, 0);
  const table = <Table head={["", unit]} rows={items.map((r) => [r.label, r.n])} />;
  const every = Math.max(1, Math.ceil(items.length / 10));
  return (
    <ChartFrame table={table} note={note}>
      <div className="flex h-[170px] items-end gap-[3px] border-b border-line pb-px">
        {items.map((r) => (
          <div key={r.label} {...mark(r.label, [{ label: unit[0].toUpperCase() + unit.slice(1), value: r.n, tone: "cobalt" }, { label: "Share", value: `${pct(r.n, total)}%` }])}
            className="group flex h-full min-w-0 flex-1 cursor-default flex-col justify-end outline-none">
            <div className="rounded-t-[4px] bg-cobalt transition-[filter] group-hover:brightness-110 group-focus-visible:ring-2 group-focus-visible:ring-ink" style={{ height: `${Math.max(r.n ? 2 : 0, (r.n / top) * 100)}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-[3px]">
        {items.map((r, i) => <span key={r.label} className="num min-w-0 flex-1 truncate text-center text-[10px] text-faint">{i % every === 0 ? r.label : ""}</span>)}
      </div>
    </ChartFrame>
  );
}

// ---------------------------------------------------------------- A/B: conversion per variant + probability meter
export type VariantRow = { variant: string; exposed: number; converted: number; rate: number };
export function VariantBars({ rows, goal, control }: { rows: VariantRow[]; goal: string | null; control: string }) {
  return <TipLayer><VariantInner rows={rows} goal={goal} control={control} /></TipLayer>;
}
function VariantInner({ rows, goal, control }: { rows: VariantRow[]; goal: string | null; control: string }) {
  const mark = useMark();
  const top = Math.max(0.01, ...rows.map((r) => r.rate));
  const base = rows.find((r) => r.variant === control) ?? rows[0];
  const table = <Table head={["Variant", "Saw it", `Reached ${goal ?? "goal"}`, "Conversion"]} rows={rows.map((r) => [r.variant, r.exposed, r.converted, `${(r.rate * 100).toFixed(1)}%`])} />;
  return (
    <ChartFrame table={table} note={goal ? <>Goal: <code className="font-mono text-[11.5px]">{goal}</code></> : "No goal set"}>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {rows.map((r) => {
          const lift = base && r !== base && base.rate > 0 ? (r.rate - base.rate) / base.rate : null;
          return (
            <li key={r.variant} {...mark(`Variant ${r.variant}`, [
              { label: "Conversion", value: `${(r.rate * 100).toFixed(1)}%`, tone: "cobalt" },
              { label: "Reached the goal", value: `${r.converted} of ${r.exposed}` },
              ...(lift !== null ? [{ label: `vs ${base.variant}`, value: `${lift >= 0 ? "+" : ""}${Math.round(lift * 100)}%`, tone: lift >= 0 ? ("green" as const) : ("rose" as const) }] : []),
            ])} className="grid cursor-default grid-cols-[26px_1fr_92px] items-center gap-2.5 rounded-lg px-1 py-1 outline-none hover:bg-page focus-visible:ring-2 focus-visible:ring-ink">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-page text-[12px] font-extrabold">{r.variant}</span>
              <span className="h-3 overflow-hidden rounded-full bg-page"><span className="block h-full rounded-full bg-cobalt" style={{ width: `${(r.rate / top) * 100}%`, opacity: r === base ? 0.55 : 1 }} /></span>
              <span className="num text-right text-[12.5px]"><b>{(r.rate * 100).toFixed(1)}%</b> <span className="text-mute">{r.converted}/{r.exposed}</span></span>
            </li>
          );
        })}
      </ul>
    </ChartFrame>
  );
}

/** P(challenger better), with the 95% decision line. */
export function ProbabilityMeter({ prob, challenger, control }: { prob: number; challenger: string; control: string }) {
  return <TipLayer><ProbInner prob={prob} challenger={challenger} control={control} /></TipLayer>;
}
function ProbInner({ prob, challenger, control }: { prob: number; challenger: string; control: string }) {
  const mark = useMark();
  const p = Math.round(prob * 100);
  const decided = prob >= 0.95 || prob <= 0.05;
  return (
    <div {...mark("Bayesian result", [
      { label: `${challenger} better than ${control}`, value: `${p}%`, tone: "cobalt" },
      { label: `${control} better than ${challenger}`, value: `${100 - p}%` },
      { label: "Decision at", value: "95%" },
    ])} className="cursor-default rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ink">
      <div className="mb-1 flex justify-between text-[11.5px] text-mute"><span>{control} better</span><span>{challenger} better</span></div>
      <div className="relative h-3 rounded-full bg-page">
        <span className={`absolute inset-y-0 left-0 rounded-full ${decided ? "bg-green" : "bg-cobalt"}`} style={{ width: `${p}%` }} />
        <span className="absolute -top-1 h-5 w-0.5 bg-ink" style={{ left: "95%" }} aria-hidden />
        <span className="absolute -top-1 h-5 w-0.5 bg-ink/40" style={{ left: "5%" }} aria-hidden />
      </div>
      <div className="num mt-1 text-right text-[11px] text-faint">decision lines at 5% and 95%</div>
    </div>
  );
}
