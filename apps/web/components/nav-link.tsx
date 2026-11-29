"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function SideLink({ href, children, badge, match }: { href: string; children: React.ReactNode; badge?: number | string; match?: string }) {
  const path = usePathname();
  const active = match ? new RegExp(match).test(path) : path === href;
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex items-center justify-between rounded-[11px] px-3 py-2.5 text-[14px] no-underline transition-colors ${active ? "bg-[#EBEBEC] font-bold text-ink" : "font-medium text-ink-2 hover:bg-page"}`}
    >
      {children}
      {badge !== undefined && badge !== 0 && (
        <span className="num rounded-md border border-line bg-white px-1.5 py-px text-[11px] text-mute">{badge}</span>
      )}
    </Link>
  );
}

export function PillLink({ href, children, match }: { href: string; children: React.ReactNode; match?: string }) {
  const path = usePathname();
  const active = match ? new RegExp(match).test(path) : path === href;
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`inline-flex h-9 items-center rounded-full px-4 text-[13.5px] font-semibold no-underline ${active ? "bg-ink text-white" : "text-ink-2 hover:bg-page"}`}
    >
      {children}
    </Link>
  );
}
