"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { SearchField } from "@heroui/react";
import type { RankedTest } from "@/lib/matching";
import { eur } from "@/lib/credits";
import { Cover, kindLabel, timeLabel, initials } from "../_components/cover";
import { SampleBadge, Empty } from "@/components/ui";

const FILTERS = ["For you", "Web", "Phone", "Desktop", "Highest reward", "Quick (< 20 min)", "Cash", "Perks"] as const;
type F = (typeof FILTERS)[number];

function apply(items: RankedTest[], f: F, query: string): RankedTest[] {
  let out = items;
  if (f === "Web") out = out.filter((t) => t.platform === "web");
  if (f === "Phone") out = out.filter((t) => t.platform === "ios" || t.platform === "android");
  if (f === "Desktop") out = out.filter((t) => t.platform === "desktop");
  if (f === "Quick (< 20 min)") out = out.filter((t) => t.est_minutes < 20);
  if (f === "Cash") out = out.filter((t) => t.reward_type !== "perk");
  if (f === "Perks") out = out.filter((t) => t.reward_type !== "cash");
  if (f === "Highest reward") out = [...out].sort((a, b) => b.maxCredits - a.maxCredits);
  const qq = query.trim().toLowerCase();
  if (qq) out = out.filter((t) => `${t.title} ${t.product} ${t.summary} ${t.category} ${t.creator}`.toLowerCase().includes(qq));
  return out;
}

// Mixed card sizes: a repeating pattern, only on wide screens.
const SIZE = ["sm:col-span-2 sm:row-span-2", "", "", "sm:row-span-2", "sm:col-span-2", "", ""];
const HEIGHT = [300, 170, 170, 300, 190, 170, 170];

function tag(t: RankedTest): { text: string; cls: string } {
  if (t.spotsLeft <= 3) return { text: `${t.spotsLeft} spot${t.spotsLeft === 1 ? "" : "s"} left`, cls: "text-rose-ink" };
  if (t.published_at && Date.now() - new Date(t.published_at).getTime() < 86_400_000) return { text: "New today", cls: "text-green-ink" };
  if (t.reward_type === "perk" && t.perk_description) return { text: t.perk_description.slice(0, 32), cls: "text-amber-ink" };
  return { text: `${t.spotsLeft} of ${t.spots} spots left`, cls: "text-ink-2" };
}

export function FeedClient({ items }: { items: RankedTest[] }) {
  const [f, setF] = useState<F>("For you");
  const [query, setQuery] = useState("");
  const shown = useMemo(() => apply(items, f, query), [items, f, query]);

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Filter" className="flex flex-1 flex-wrap gap-1.5">
          {FILTERS.map((x) => (
            <button
              key={x}
              type="button"
              aria-pressed={x === f}
              onClick={() => setF(x)}
              className={`h-9 rounded-full px-3.5 text-[13px] font-semibold ${x === f ? "bg-ink text-white" : "bg-white text-ink-2 shadow-[0_0_0_1px_rgba(24,24,27,0.08)] hover:text-ink"}`}
            >
              {x}
            </button>
          ))}
        </div>
        <SearchField aria-label="Search products" value={query} onChange={setQuery} className="w-full sm:w-[260px]">
          <SearchField.Group>
            <SearchField.SearchIcon />
            <SearchField.Input placeholder="Search products" />
            <SearchField.ClearButton />
          </SearchField.Group>
        </SearchField>
      </div>

      {shown.length === 0 ? (
        <Empty title={items.length === 0 ? "No open tests match you right now" : "Nothing matches this filter"}>
          {items.length === 0 ? "New products arrive every day. Add more devices or languages to your profile to see more." : "Try another filter."}
        </Empty>
      ) : (
        <section aria-label="Products" className="grid grid-flow-dense grid-cols-1 gap-4 sm:grid-cols-[repeat(auto-fill,minmax(270px,1fr))]">
          {shown.map((t, i) => {
            const tg = tag(t);
            const size = f === "For you" && !query ? SIZE[i % 7] : "";
            const h = f === "For you" && !query ? HEIGHT[i % 7] : 170;
            return (
              <Link
                key={t.id}
                href={`/t/tests/${t.id}`}
                className={`flex flex-col overflow-hidden rounded-[18px] bg-white text-ink no-underline shadow-card transition-transform hover:-translate-y-0.5 ${size}`}
              >
                <div className="relative flex flex-1 flex-col">
                  <Cover cover={t.cover} category={t.category} id={t.id} height={h} widthPct={size.includes("col-span-2") ? 64 : 76} className="flex-1" />
                  <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-[11.5px] font-bold text-ink-2">{kindLabel(t.category, t.platform)}</span>
                  <span className="num absolute right-3 top-3 rounded-full bg-amber px-2.5 py-1 text-[12px] font-extrabold text-[#1A1206]">up to {eur(t.maxCredits)}</span>
                </div>
                <div className="flex flex-col gap-2 px-4 pb-4 pt-3.5">
                  <div className="flex items-baseline justify-between gap-2.5">
                    <span className="text-[17px] font-extrabold tracking-[-0.01em]">{t.title}</span>
                    <span className="whitespace-nowrap text-[12px] text-mute">{timeLabel(t.est_minutes, t.days)}</span>
                  </div>
                  <p className="m-0 line-clamp-3 text-[13.5px] leading-normal text-ink-2">{t.summary}</p>
                  <div className="num text-[12px] text-mute">
                    Steps {t.stepsCredits} cr · insight up to {t.feedbackPool} cr{t.firstFinder ? ` · first finder +${t.firstFinder} cr` : ""} · {t.reward_type === "cash" ? "cash" : t.reward_type === "perk" ? "perk" : "cash or perk"}
                  </div>
                  {t.reasons[0] && <div className="text-[12px] font-semibold text-cobalt">Why you: {t.reasons[0]}</div>}
                  <div className="mt-0.5 flex items-center gap-2">
                    <span aria-hidden className="inline-flex h-[22px] w-[22px] items-center justify-center rounded-full bg-page text-[10.5px] font-extrabold text-ink-2">{initials(t.creator)}</span>
                    <span className="flex-1 truncate text-[12.5px] text-ink-2">{t.creator} · {t.product}</span>
                    {t.is_sample && <SampleBadge />}
                    <span className={`text-[11.5px] font-bold ${tg.cls}`}>{tg.text}</span>
                  </div>
                </div>
              </Link>
            );
          })}
        </section>
      )}
    </>
  );
}
