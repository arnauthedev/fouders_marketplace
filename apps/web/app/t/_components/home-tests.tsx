"use client";
import Link from "next/link";
import { useState } from "react";
import type { RankedTest } from "@/lib/matching";
import { eur } from "@/lib/credits";
import { SampleBadge, Empty } from "@/components/ui";
import { PLATFORM_LABEL, timeLabel } from "./cover";

const FILTERS = ["All", "Web", "Phone", "Desktop"] as const;
const match = (t: RankedTest, f: (typeof FILTERS)[number]) =>
  f === "All" || (f === "Web" && t.platform === "web") || (f === "Phone" && (t.platform === "ios" || t.platform === "android")) || (f === "Desktop" && t.platform === "desktop");

export function HomeTests({ tests, hasMore }: { tests: RankedTest[]; hasMore: boolean }) {
  const [f, setF] = useState<(typeof FILTERS)[number]>("All");
  const shown = tests.filter((t) => match(t, f));
  return (
    <section aria-label="Recommended for you" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="m-0 text-[19px] font-extrabold">Recommended for you</h2>
        <div role="group" aria-label="Platform" className="flex gap-1.5">
          {FILTERS.map((x) => (
            <button key={x} type="button" aria-pressed={x === f} onClick={() => setF(x)} className={`h-9 rounded-full border px-3.5 text-[13px] font-semibold ${x === f ? "border-ink bg-ink text-white" : "border-line bg-white"}`}>
              {x}
            </button>
          ))}
        </div>
      </div>
      {shown.length === 0 ? (
        <Empty title="Nothing here yet">New products arrive every day. <Link className="link" href="/t/discover">Browse everything</Link></Empty>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((t) => (
            <article key={t.id} className="flex flex-col gap-3 rounded-[18px] bg-white p-4 shadow-card">
              <div className="flex items-center gap-3">
                <span aria-hidden className="inline-flex h-11 w-11 items-center justify-center rounded-[12px] bg-page text-[18px] font-extrabold">{t.cover.emoji ?? t.title[0]?.toUpperCase()}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-extrabold">{t.title}</div>
                  <div className="truncate text-[12.5px] text-mute">{t.category} · {t.creator}</div>
                </div>
                {t.is_sample && <SampleBadge />}
              </div>
              <p className="m-0 line-clamp-2 text-[13.5px] leading-normal text-ink-2">{t.summary}</p>
              <div className="flex gap-2 text-[12px] font-semibold text-ink-2">
                <span className="rounded-full bg-page px-2.5 py-1">{PLATFORM_LABEL[t.platform] ?? t.platform}</span>
                <span className="rounded-full bg-page px-2.5 py-1">{timeLabel(t.est_minutes, t.days)}</span>
              </div>
              <div className="mt-auto flex items-end justify-between gap-2">
                <div>
                  <div className="text-[12px] text-mute">Earn up to</div>
                  <div className="num text-[20px] font-extrabold text-amber-ink">{eur(t.maxCredits)}</div>
                </div>
                <Link href={`/t/tests/${t.id}`} className="inline-flex h-10 items-center rounded-[12px] bg-ink px-4 text-[13.5px] font-bold text-white no-underline">Start</Link>
              </div>
              {t.reasons[0] && <div className="border-t border-page pt-2 text-[12.5px] font-semibold text-cobalt">{t.reasons[0]}</div>}
            </article>
          ))}
        </div>
      )}
      {hasMore && <Link href="/t/discover" className="link self-start text-[13.5px] font-semibold">See all tests →</Link>}
    </section>
  );
}
