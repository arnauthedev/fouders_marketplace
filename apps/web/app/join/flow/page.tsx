import { redirect } from "next/navigation";
import { requirePageUser } from "@/lib/auth";
import { ensureOnboarding } from "@/lib/onboarding";
import { Wizard } from "./wizard";

export const metadata = { title: "Set up your tester profile" };
export const dynamic = "force-dynamic";

export default async function FlowPage() {
  const user = await requirePageUser("tester", "/join/flow");
  const ob = await ensureOnboarding(user);
  if (ob.status === "waitlisted") redirect("/waitlist");
  if (ob.status === "active" || ob.step === "done") redirect("/done");
  return (
    <Wizard
      email={user.email}
      initial={{
        step: ob.step,
        name: user.name,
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
