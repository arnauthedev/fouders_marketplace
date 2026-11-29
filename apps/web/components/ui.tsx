// Small presentational helpers shared by founder and tester screens (server-safe, no hooks).
import { crEur } from "@/lib/credits";

export function Credits({ value, className = "", strong = false }: { value: number; className?: string; strong?: boolean }) {
  return <span className={`num ${strong ? "font-bold" : ""} ${className}`}>{crEur(value)}</span>;
}

/** Amber chip: money and credits only. */
export function MoneyChip({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={`num inline-flex h-7 items-center gap-1.5 rounded-full bg-amber-tint px-3 text-[13px] font-bold text-amber-deep ${className}`}>
      <span aria-hidden className="h-2 w-2 rounded-full bg-amber" />
      {children}
    </span>
  );
}

export function SampleBadge({ className = "" }: { className?: string }) {
  return (
    <span title="Sample data for the demo, not a real person or result" className={`inline-flex h-5 items-center rounded-full border border-dashed border-faint px-2 text-[10.5px] font-bold uppercase tracking-wide text-mute ${className}`}>
      sample
    </span>
  );
}

export function Panel({ title, action, children, className = "", pad = true }: { title?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={`rounded-[18px] bg-white shadow-card ${pad ? "p-5" : ""} ${className}`}>
      {(title || action) && (
        <div className={`mb-3 flex items-center justify-between gap-3 ${pad ? "" : "px-5 pt-5"}`}>
          {title && <h2 className="m-0 text-[15px] font-bold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Kpi({ label, value, sub, tone = "ink" }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "ink" | "amber" | "cobalt" | "rose" | "green" }) {
  const color = { ink: "text-ink", amber: "text-amber-ink", cobalt: "text-cobalt", rose: "text-rose-ink", green: "text-green-ink" }[tone];
  return (
    <div className="overflow-hidden rounded-[18px] border border-line bg-page">
      <div className="rounded-b-[16px] border-b border-line bg-white px-4 pb-4 pt-3.5">
        <div className="text-[13px] font-medium text-mute">{label}</div>
        <div className={`num mt-1 text-[28px] font-extrabold leading-tight tracking-tight ${color}`}>{value}</div>
      </div>
      {sub && <div className="px-4 py-2 text-[12.5px] text-mute">{sub}</div>}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-[18px] border border-dashed border-line bg-subtle p-8 text-center">
      <div className="font-bold">{title}</div>
      {children && <div className="mt-1 text-[13.5px] text-mute">{children}</div>}
    </div>
  );
}

export function Bar({ value, max, tone = "cobalt" }: { value: number; max: number; tone?: "cobalt" | "amber" | "rose" | "green" }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const bg = { cobalt: "bg-cobalt", amber: "bg-amber", rose: "bg-rose", green: "bg-green" }[tone];
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-page" role="presentation">
      <div className={`h-full rounded-full ${bg}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function fmtDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}:${String(s % 60).padStart(2, "0")}`;
}
export function timeAgo(d: string | Date): string {
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}
