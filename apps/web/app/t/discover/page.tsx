import Link from "next/link";
import { requirePageUser } from "@/lib/auth";
import { TesterShell } from "@/components/tester-shell";
import { rankTestsForTester } from "@/lib/matching";
import { testerStats, greeting } from "../_lib";
import { FeedClient } from "./feed-client";

export const metadata = { title: "Discover" };
export const dynamic = "force-dynamic";

export default async function DiscoverPage() {
  const user = await requirePageUser("tester", "/t/discover");
  const [ranked, stats] = await Promise.all([rankTestsForTester(user.id), testerStats(user.id)]);
  const firstName = (user.name || "").split(" ")[0];
  return (
    <TesterShell user={user}>
      <div className="flex flex-col gap-[18px]">
        <div>
          <div className="text-[13px] font-medium text-mute">
            {greeting()}{firstName ? `, ${firstName}` : ""} · Level {stats.level.level} {stats.level.name}
          </div>
          <h1 className="m-0 mt-1 text-[28px] font-extrabold tracking-[-0.03em] sm:text-[32px]">Products waiting for your eye</h1>
        </div>
        {!stats.onboarded && (
          <div className="flex flex-wrap items-center gap-3 rounded-[18px] bg-cobalt-tint px-4 py-3 text-[13.5px]">
            <span className="flex-1">Tell us your skills and devices so we can rank tests for you and explain why you match.</span>
            <Link href="/t/start" className="inline-flex h-9 items-center rounded-full bg-ink px-4 text-[13px] font-bold text-white no-underline">Finish profile</Link>
          </div>
        )}
        <FeedClient items={ranked} />
      </div>
    </TesterShell>
  );
}
