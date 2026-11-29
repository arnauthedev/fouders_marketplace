import Link from "next/link";
import { requirePageUser } from "@/lib/auth";
import { FounderShell } from "@/components/founder-shell";
import { Panel } from "@/components/ui";
import { founderTests, testSessions } from "@/lib/founder-queries";
import { isUuid } from "@/lib/http";
import { SessionTable } from "../_founder/session-table";
import { AutoRefresh } from "../_founder/widgets";

export const metadata = { title: "Sessions" };

export default async function SessionsPage({ searchParams }: { searchParams: Promise<{ test?: string }> }) {
  const user = await requirePageUser("founder", "/f/sessions");
  const { test } = await searchParams;
  const testId = test && isUuid(test) ? test : undefined;
  const [tests, rows] = await Promise.all([founderTests(user.id), testSessions(user.id, testId)]);
  return (
    <FounderShell user={user} title="Sessions">
      <AutoRefresh seconds={15} />
      <nav aria-label="Filter by test" className="flex flex-wrap gap-1.5">
        <Link href="/f/sessions" aria-current={!testId ? "page" : undefined} className={`inline-flex h-9 items-center rounded-xl border px-3 text-[13px] font-semibold no-underline ${!testId ? "border-ink bg-white" : "border-line bg-subtle text-ink-2"}`}>All tests</Link>
        {tests.map((t) => (
          <Link key={t.id} href={`/f/sessions?test=${t.id}`} aria-current={t.id === testId ? "page" : undefined}
            className={`inline-flex h-9 items-center rounded-xl border px-3 text-[13px] font-semibold no-underline ${t.id === testId ? "border-ink bg-white" : "border-line bg-subtle text-ink-2"}`}>
            {t.title.slice(0, 36)} <span className="num ml-1.5 text-mute">{t.joined}</span>
          </Link>
        ))}
      </nav>
      <Panel pad={false} title={`${rows.length} ${rows.length === 1 ? "session" : "sessions"}`}>
        <SessionTable rows={rows} showTest={!testId} />
      </Panel>
      <p className="m-0 text-[12.5px] text-mute">Recordings are visible only to you, the founder of the test, and to the tester who made them. Testers can delete theirs at any time.</p>
    </FounderShell>
  );
}
