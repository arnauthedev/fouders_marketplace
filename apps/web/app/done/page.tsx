import { Brand } from "@/components/brand";
import { requirePageUser } from "@/lib/auth";
import { getOnboarding } from "@/lib/onboarding";
import { redirect } from "next/navigation";
import Link from "next/link";

export const metadata = { title: "You're in the pool" };
export const dynamic = "force-dynamic";

export default async function DonePage() {
  const user = await requirePageUser("tester", "/done");
  const ob = await getOnboarding(user.id);
  if (ob?.status !== "active") redirect("/join/flow");
  return (
    <div className="flex min-h-dvh items-center justify-center bg-page p-4">
      <div className="w-full max-w-[460px] rounded-[18px] bg-white p-7 shadow-card">
        <Brand />
        <h1 className="mb-2 mt-6 text-[26px] font-extrabold tracking-tight">You're in the pool</h1>
        <p className="m-0 text-[14px] text-mute">You'll get an email when a founder's product matches you. Until then, you can look at tests that are open right now.</p>
        <Link href="/t/discover" className="mt-5 inline-flex h-11 items-center rounded-full bg-ink px-5 text-[14px] font-bold text-white no-underline">See open tests</Link>
      </div>
    </div>
  );
}
