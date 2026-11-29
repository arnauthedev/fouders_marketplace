import { Brand } from "./brand";
import { PillLink } from "./nav-link";
import { MoneyChip } from "./ui";
import { one } from "@/lib/db";
import { crEur } from "@/lib/credits";
import type { SessionUser } from "@/lib/auth";
import Link from "next/link";

/** Tester shell (v4): top bar with pill nav and amber balance chip; content max 1240px. */
export async function TesterShell({ user, children, wide = false }: { user: SessionUser | null; children: React.ReactNode; wide?: boolean }) {
  const bal = user
    ? await one<{ total: number }>(
        `SELECT COALESCE(sum(credits), 0)::int AS total FROM payouts WHERE tester_id = $1`,
        [user.id],
      )
    : null;
  return (
    <div className="min-h-dvh bg-page">
      <header className="sticky top-0 z-20 border-b border-line bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-3 px-4 py-3">
          <Brand href={user ? "/t" : "/"} />
          <nav aria-label="Tester" className="order-3 flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto">
            <PillLink href="/t/discover" match="^/t/(discover|tests)">Discover</PillLink>
            <PillLink href="/t" match="^/t$">Home</PillLink>
            <PillLink href="/t/invites" match="^/t/invites">Invites</PillLink>
            <PillLink href="/t/rewards">Rewards</PillLink>
            <PillLink href="/t/start">Profile</PillLink>
          </nav>
          <div className="flex-1" />
          {user ? (
            <>
              <Link href="/t/rewards" className="no-underline" aria-label="Your balance"><MoneyChip>{crEur(bal?.total ?? 0)}</MoneyChip></Link>
              <form action="/api/auth/logout" method="post"><button className="text-[13px] text-mute hover:text-ink" type="submit">Sign out</button></form>
            </>
          ) : (
            <Link href="/login?role=tester" className="inline-flex h-9 items-center rounded-full bg-ink px-4 text-[13px] font-bold text-white no-underline">Sign in</Link>
          )}
        </div>
      </header>
      <main className={`mx-auto px-4 pb-16 pt-6 ${wide ? "max-w-[1240px]" : "max-w-[1240px]"}`}>{children}</main>
    </div>
  );
}
