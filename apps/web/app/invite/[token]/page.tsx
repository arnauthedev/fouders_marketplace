import { redirect } from "next/navigation";
import { Brand } from "@/components/brand";
import { currentUser } from "@/lib/auth";
import { one } from "@/lib/db";
import { readToken } from "@/lib/sourcing";
import { LoginForm } from "../../login/login-form";

export const metadata = { title: "You're invited to test a product", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const id = readToken("invite", token);
  const c = id
    ? await one<{ name: string; email: string | null; status: string; product: string; prompt: string; persona: { summary: string } }>(
        `SELECT c.name, c.email, c.status, r.product, r.prompt, r.persona FROM sourcing_candidates c JOIN sourcing_requests r ON r.id = c.request_id WHERE c.id = $1`, [id])
    : null;
  if (!c || c.status === "opted_out" || c.status === "deleted") {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-page p-4">
        <div className="w-full max-w-[420px] rounded-[18px] bg-white p-7 shadow-card"><Brand /><h1 className="mb-1 mt-6 text-[22px] font-extrabold">This invitation is no longer active</h1>
          <p className="m-0 text-[14px] text-mute">It may have expired or been withdrawn. You can still <a className="link" href="/join">join the tester pool</a> yourself.</p></div>
      </div>
    );
  }
  const next = `/join/flow?invite=${encodeURIComponent(token)}`;
  const u = await currentUser();
  if (u?.role === "tester") redirect(next);
  const first = c.name.split(" ")[0];
  return (
    <div className="min-h-dvh bg-page p-4">
      <div className="mx-auto flex max-w-[480px] flex-col gap-5 pt-6 sm:pt-12">
        <Brand />
        <div className="rounded-[18px] bg-white p-6 shadow-card sm:p-7">
          <h1 className="m-0 text-[26px] font-extrabold leading-tight tracking-[-0.02em]">{first ? `${first}, ` : ""}a founder would like your feedback on {c.product}</h1>
          <p className="m-0 mt-3 text-[14px] text-ink-2">The founder is looking for: <i>{c.persona?.summary || c.prompt}</i></p>
          <p className="m-0 mt-2 text-[14px] text-mute">You earn Alpha credits (1 credit = €0.10) for the steps you complete and for useful feedback. The founder pays you directly; Alpha never holds money. The sign-up takes about 6 minutes and we've already filled in what we found about you.</p>
          <LoginForm role="tester" lockRole next={next} defaultEmail={c.email ?? ""} cta="Continue with email" />
          <p className="m-0 mt-4 text-[12.5px] text-mute">Not interested? <a className="link" href={`/optout/${encodeURIComponent(token)}`}>Opt out and delete my data</a>.</p>
        </div>
      </div>
    </div>
  );
}
