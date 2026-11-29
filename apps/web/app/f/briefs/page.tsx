import Link from "next/link";
import { requirePageUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { FounderShell } from "@/components/founder-shell";
import { Empty, Panel, timeAgo } from "@/components/ui";

export const metadata = { title: "Match & invite" };
export const dynamic = "force-dynamic";

const LABEL: Record<string, string> = { drafting: "Draft", confirmed: "Spec confirmed", matching: "Finding testers", shortlist: "Shortlist ready", launched: "Live", closed: "Closed" };

export default async function BriefsPage() {
  const user = await requirePageUser("founder", "/f/briefs");
  const rows = await q<{ id: string; status: string; spec: { product?: { name?: string }; goal?: string }; created_at: string; invited: number; accepted: number; done: number; target: number }>(
    `SELECT b.id, b.status, b.spec, b.created_at,
            count(m.id) FILTER (WHERE m.status IN ('invited','accepted','completed','rated','declined','timed_out'))::int AS invited,
            count(m.id) FILTER (WHERE m.status IN ('accepted','completed','rated'))::int AS accepted,
            count(m.id) FILTER (WHERE m.status IN ('completed','rated'))::int AS done,
            COALESCE((b.spec->>'tester_count')::int, 0) AS target
     FROM test_briefs b LEFT JOIN test_matches m ON m.brief_id = b.id WHERE b.founder_id = $1 GROUP BY b.id ORDER BY b.created_at DESC LIMIT 50`,
    [user.id],
  );
  return (
    <FounderShell user={user} title="Match & invite" actions={<Link href="/f/briefs/new" className="inline-flex h-9 items-center rounded-full bg-ink px-4 text-[13px] font-bold text-white no-underline">New test</Link>}>
      <div className="flex flex-col gap-4 p-5">
        {rows.length === 0 ? (
          <Empty title="No tests yet">Describe your product by voice or text and Alpha finds testers who fit, then you approve who to invite. <Link href="/f/briefs/new" className="link font-semibold">Start a new test</Link></Empty>
        ) : (
          <Panel title="Your tests" pad={false}>
            <ul className="m-0 list-none divide-y divide-line p-0">
              {rows.map((r) => (
                <li key={r.id}>
                  <Link href={`/f/briefs/${r.id}`} className="flex flex-wrap items-center gap-3 px-5 py-3.5 text-ink no-underline hover:bg-subtle">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">{r.spec?.product?.name || "Untitled product"}</div>
                      <div className="truncate text-[13px] text-mute">{r.spec?.goal || "No goal yet"} · {timeAgo(r.created_at)}</div>
                    </div>
                    {r.status === "launched" && <span className="num text-[13px] text-ink-2">{r.invited} invited · {r.accepted} accepted · {r.done} done</span>}
                    <span className="rounded-full bg-cobalt-tint px-3 py-1 text-[12.5px] font-semibold text-cobalt">{LABEL[r.status] ?? r.status}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </div>
    </FounderShell>
  );
}
