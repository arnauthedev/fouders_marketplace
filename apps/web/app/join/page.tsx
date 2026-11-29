import { redirect } from "next/navigation";
import { Brand } from "@/components/brand";
import { currentUser } from "@/lib/auth";
import { LoginForm } from "../login/login-form";

export const metadata = { title: "Join the tester pool" };
export const dynamic = "force-dynamic";

const POINTS = [
  ["Test products before they launch", "Founders of early-stage apps need real people. You get there first."],
  ["Earn credits for what you actually do", "1 credit = €0.10. Founders pay you directly. Alpha never holds money."],
  ["Your feedback shapes the product", "Specific, reproducible feedback earns bonus credits."],
];

export default async function JoinPage() {
  const u = await currentUser();
  if (u?.role === "tester") redirect("/join/flow");
  return (
    <div className="min-h-dvh bg-page p-4">
      <div className="mx-auto flex max-w-[460px] flex-col gap-5 pt-6 sm:pt-12">
        <Brand />
        <div className="rounded-[18px] bg-white p-6 shadow-card sm:p-7">
          <h1 className="m-0 text-[28px] font-extrabold leading-tight tracking-[-0.02em]">Get paid to shape products before they launch</h1>
          <ul className="m-0 mt-4 flex list-none flex-col gap-3 p-0">
            {POINTS.map(([t, d]) => (
              <li key={t} className="text-[14px]">
                <div className="font-semibold">{t}</div>
                <div className="text-mute">{d}</div>
              </li>
            ))}
          </ul>
          <p className="m-0 mt-5 text-[13px] text-mute">Takes about 6 minutes. We send a one-time sign-in link to your email, no password. You can stop and come back any time.</p>
          <LoginForm role="tester" lockRole next="/join/flow" cta="Continue with email" />
        </div>
      </div>
    </div>
  );
}
