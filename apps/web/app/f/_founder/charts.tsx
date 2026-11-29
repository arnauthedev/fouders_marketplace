// Hand-made charts (no chart library). Cobalt = data, rose = struggles. Each chart has a text alternative.
import type { FunnelStep } from "@/lib/founder-queries";

export function FunnelChart({ rows, total }: { rows: FunnelStep[]; total: number }) {
  const max = Math.max(1, total, ...rows.map((r) => r.reached + r.struggled));
  const ticks = [1, 0.75, 0.5, 0.25, 0].map((f) => Math.round(max * f));
  const alt = rows.map((r) => `${r.label}: ${r.reached} got through, ${r.struggled} struggled`).join("; ");
  return (
    <div className="flex gap-3">
      <div className="num flex flex-col justify-between pb-6 text-right text-[11px] text-faint" aria-hidden>
        {ticks.map((t, i) => <span key={i}>{t}</span>)}
      </div>
      <div role="img" aria-label={`Testers per step. ${alt}`} className="flex min-h-[190px] min-w-0 flex-1 items-end gap-1.5 sm:gap-4">
        {rows.map((r) => {
          const ok = (r.reached / max) * 100;
          const st = (Math.min(r.struggled, max - r.reached) / max) * 100;
          return (
            <div key={r.key} className="flex h-full min-w-0 flex-1 flex-col items-center gap-1.5">
              <div className="relative flex w-full max-w-[64px] flex-1 flex-col justify-end overflow-hidden rounded-[10px] bg-page">
                {st > 0 && <div className="w-full bg-rose" style={{ height: `${st}%` }} title={`${r.struggled} struggled`} />}
                <div className="w-full rounded-t-[4px] bg-cobalt" style={{ height: `${ok}%` }} title={`${r.reached} got through`} />
              </div>
              <span className="num text-[12px] font-bold">{r.reached}</span>
              <span className="line-clamp-2 h-8 w-full break-words text-center text-[11px] leading-tight text-mute sm:text-[11.5px]">{r.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const COUNTRY: Record<string, string> = { DE: "Germany", ES: "Spain", NL: "Netherlands", FR: "France", GB: "United Kingdom", US: "United States", IT: "Italy", PT: "Portugal", AT: "Austria", CH: "Switzerland", PL: "Poland", SE: "Sweden", BE: "Belgium", IE: "Ireland", DK: "Denmark", TR: "Türkiye", IN: "India", BR: "Brazil", CA: "Canada" };
export const countryName = (c: string) => COUNTRY[c] ?? (c === "··" || c === "??" ? "Unknown" : c);

export function CountryBars({ rows }: { rows: { country: string; n: number }[] }) {
  const total = rows.reduce((a, r) => a + r.n, 0);
  const top = rows.slice(0, 4);
  const rest = rows.slice(4).reduce((a, r) => a + r.n, 0);
  const list = rest ? [...top, { country: "··", n: rest }] : top;
  return (
    <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
      {list.map((r) => {
        const pct = total ? Math.round((r.n / total) * 100) : 0;
        return (
          <li key={r.country} className="grid grid-cols-[28px_1fr_40px] items-center gap-2.5">
            <span className="num rounded-md bg-page py-0.5 text-center text-[11px] font-bold text-ink-2">{r.country === "··" ? "··" : r.country}</span>
            <div><div className="mb-1 text-[13px]">{r.country === "··" && rest ? "Other" : countryName(r.country)}</div>
              <div className="h-2 overflow-hidden rounded-full bg-page"><div className="h-full rounded-full bg-cobalt" style={{ width: `${pct}%` }} /></div></div>
            <span className="num text-right text-[13px] font-semibold">{pct}%</span>
          </li>
        );
      })}
    </ul>
  );
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const BUCKETS = ["0–3", "3–6", "6–9", "9–12", "12–15", "15–18", "18–21", "21–24"];
export function Heatmap({ grid }: { grid: number[][] }) {
  const max = Math.max(1, ...grid.flat());
  let best = { d: 0, h: 0, n: 0 };
  grid.forEach((row, d) => row.forEach((n, h) => { if (n > best.n) best = { d, h, n }; }));
  const cols = [2, 3, 4, 5, 6, 7]; // 6:00–24:00 like the design; night buckets folded into a tooltip
  return (
    <div>
      <div role="img" aria-label={best.n ? `Most sessions on ${DAYS[best.d]} ${BUCKETS[best.h]}` : "No sessions yet"} className="grid grid-cols-[34px_repeat(6,minmax(0,1fr))] gap-1">
        <span />
        {cols.map((h) => <span key={h} className="num text-center text-[10.5px] text-faint">{BUCKETS[h]}</span>)}
        {grid.map((row, d) => (
          <div key={d} className="contents">
            <span className="text-[11px] text-mute">{DAYS[d]}</span>
            {cols.map((h) => {
              const n = row[h] + (h === 2 ? row[0] + row[1] : 0);
              const a = n ? 0.15 + 0.85 * (n / max) : 0;
              return <span key={h} title={`${DAYS[d]} ${BUCKETS[h]}: ${n}`} className="h-5 rounded-[5px]" style={{ background: n ? `rgba(45,91,255,${a.toFixed(2)})` : "#F4F4F5" }} />;
            })}
          </div>
        ))}
      </div>
      <p className="mb-0 mt-2 text-[12.5px] text-mute">{best.n ? `Peak: ${DAYS[best.d]} ${BUCKETS[best.h]} (Berlin time).` : "No sessions yet."} Day-2 reminders go out at each tester's usual time.</p>
    </div>
  );
}
