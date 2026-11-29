import Link from "next/link";
import { Brand } from "./brand";
import { SideLink } from "./nav-link";
import { q, one } from "@/lib/db";
import type { SessionUser } from "@/lib/auth";

/** Founder app shell (v4): white sidebar card on a zinc page, content card on the right. */
export async function FounderShell({ user, title, actions, children }: { user: SessionUser; title: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode }) {
  const [counts, product, latest] = await Promise.all([
    one<{ sessions: number; improve: number; owed: number; ab: number }>(
      `SELECT
        (SELECT count(*)::int FROM sessions s JOIN tests t ON t.id = s.test_id WHERE t.founder_id = $1) AS sessions,
        (SELECT count(*)::int FROM improve_issues i JOIN products p ON p.id = i.product_id WHERE p.founder_id = $1 AND i.stage <> 'verified') AS improve,
        (SELECT count(*)::int FROM payouts pa JOIN tests t ON t.id = pa.test_id WHERE t.founder_id = $1 AND pa.status = 'owed' AND pa.credits > 0) AS owed,
        (SELECT count(*)::int FROM experiments e JOIN products p ON p.id = e.product_id WHERE p.founder_id = $1 AND e.status = 'running') AS ab`,
      [user.id],
    ),
    one<{ name: string }>("SELECT name FROM products WHERE founder_id = $1 ORDER BY created_at DESC LIMIT 1", [user.id]),
    one<{ id: string }>("SELECT id FROM tests WHERE founder_id = $1 ORDER BY created_at DESC LIMIT 1", [user.id]),
  ]);
  const overviewHref = latest ? `/f/tests/${latest.id}` : "/f";
  const initial = (user.name || user.email).slice(0, 1).toUpperCase();
  return (
    <div className="min-h-dvh bg-page p-3">
      <div className="flex flex-wrap items-stretch gap-3">
        <nav aria-label="Main" className="flex max-w-full flex-[1_1_220px] flex-col gap-[3px] rounded-[16px] bg-subtle px-3.5 py-[18px] shadow-card md:max-w-[250px]">
          <div className="px-1.5 pb-4"><Brand href="/f" /></div>
          <div className="px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.08em] text-mute">{product?.name ?? "Your product"}</div>
          <Link href="/f/tests/new" className="mx-1 mb-2 flex h-[38px] items-center justify-center gap-1.5 rounded-[11px] bg-ink text-[13px] font-bold text-white no-underline hover:bg-ink-2">+ New stage test</Link>
          <div className="px-2.5 pb-1 pt-1 text-[11px] font-bold uppercase tracking-[0.08em] text-mute">Testing</div>
          <SideLink href={overviewHref} match="^/f(/tests/(?!new)[^/]+)?$">Stage tests</SideLink>
          <SideLink href="/f/briefs" match="^/f/briefs">Match &amp; invite</SideLink>
          <SideLink href="/f/ab" match="^/f/ab" badge={counts?.ab}>A/B tests</SideLink>
          <SideLink href="/f/improve" match="^/f/improve" badge={counts?.improve}>Auto-improve</SideLink>
          <div className="px-2.5 pb-1 pt-3.5 text-[11px] font-bold uppercase tracking-[0.08em] text-mute">People</div>
          <SideLink href="/f/sessions" match="^/f/sessions" badge={counts?.sessions}>Sessions</SideLink>
          <SideLink href="/f/payouts" match="^/f/payouts" badge={counts?.owed}>Testers &amp; payouts</SideLink>
          <div className="px-2.5 pb-1 pt-3.5 text-[11px] font-bold uppercase tracking-[0.08em] text-mute">Workspace</div>
          <SideLink href="/docs">SDK &amp; events</SideLink>
          <SideLink href="/f/improve#code">GitHub</SideLink>
          <SideLink href="/stats">Public stats</SideLink>
          <SideLink href="/f/billing">Billing</SideLink>
          <div className="mt-auto hidden flex-col gap-2 rounded-[18px] border border-line bg-white p-3.5 md:flex">
            <div className="font-bold">Re-test your fix</div>
            <div className="text-[12.5px] leading-snug text-mute">Fresh testers check whether a fix really worked.</div>
            <Link href="/f/improve" className="flex h-[38px] items-center justify-center rounded-[10px] bg-ink text-[13px] font-bold text-white no-underline">Open Auto-improve</Link>
          </div>
        </nav>
        <div className="min-w-0 flex-[999_1_640px] overflow-hidden rounded-[16px] bg-white shadow-card">
          <header className="flex flex-wrap items-center gap-2.5 border-b border-page px-[22px] py-4">
            <h1 className="m-0 flex-[1_1_240px] text-[20px] font-extrabold">{title}</h1>
            {actions}
            <span className="inline-flex h-[38px] items-center gap-2 rounded-[11px] border border-line pl-1.5 pr-3 text-[13px] font-semibold">
              <span aria-hidden className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-full bg-cobalt-tint text-[12px] font-extrabold text-cobalt">{initial}</span>
              {user.name || user.email}
            </span>
            <form action="/api/auth/logout" method="post"><button className="h-[38px] rounded-[11px] px-2 text-[13px] text-mute hover:text-ink" type="submit">Sign out</button></form>
          </header>
          <main className="flex flex-col gap-4 px-[22px] pb-6 pt-[18px]">{children}</main>
        </div>
      </div>
    </div>
  );
}
