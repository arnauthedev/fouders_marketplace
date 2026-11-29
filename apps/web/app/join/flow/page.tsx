import { redirect } from "next/navigation";
import { requirePageUser } from "@/lib/auth";
import { ensureOnboarding, getOnboarding } from "@/lib/onboarding";
import { claimInvite } from "@/lib/sourcing";
import { one } from "@/lib/db";
import { Wizard } from "./wizard";

export const metadata = { title: "Set up your tester profile" };
export const dynamic = "force-dynamic";

export default async function FlowPage({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  const sp = await searchParams;
  const user = await requirePageUser("tester", sp.invite ? `/join/flow?invite=${encodeURIComponent(sp.invite)}` : "/join/flow");
  await ensureOnboarding(user);
  let invite: { product: string; summary: string; domain: string } | null = null;
  if (sp.invite) await claimInvite(user.id, sp.invite);
  let ob = (await getOnboarding(user.id))!;
  if (ob.invite_candidate_id) {
    invite = await one<{ product: string; summary: string; domain: string }>(
      `SELECT r.product, COALESCE(r.persona->>'summary','') AS summary, COALESCE(r.persona->>'domain','') AS domain FROM sourcing_candidates c JOIN sourcing_requests r ON r.id = c.request_id WHERE c.id = $1`, [ob.invite_candidate_id]);
    ob = (await getOnboarding(user.id))!;
  }
  if (ob.status === "waitlisted") redirect("/waitlist");
  if (ob.status === "opted_out") redirect("/");
  if (ob.status === "active" || ob.step === "done") redirect("/done");
  return (
    <Wizard
      email={user.email}
      invite={invite}
      initial={{
        step: ob.step,
        name: (await one<{ name: string }>("SELECT name FROM users WHERE id = $1", [user.id]))?.name ?? user.name,
        linkedin_url: ob.linkedin_url,
        role: ob.role,
        company: ob.company,
        seniority: ob.seniority,
        skills: ob.skills,
        domain_focus: ob.domain_focus,
        extraction: ob.extraction,
        tools: ob.tools,
        pain_points: ob.pain_points,
        categories: ob.categories,
        hours_per_week: ob.hours_per_week,
        formats: ob.formats,
        timezone: ob.timezone,
      }}
    />
  );
}
