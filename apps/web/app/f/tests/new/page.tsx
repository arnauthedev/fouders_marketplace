import { requirePageUser } from "@/lib/auth";
import { FounderShell } from "@/components/founder-shell";
import { ownedTest, testSteps } from "@/lib/founder-queries";
import { isUuid } from "@/lib/http";
import { CreateForm, type CreateInitial } from "./create-form";

export const metadata = { title: "New test" };

export default async function NewTestPage({ searchParams }: { searchParams: Promise<{ retest?: string }> }) {
  const user = await requirePageUser("founder", "/f/tests/new");
  const { retest } = await searchParams;
  let initial: CreateInitial | null = null;
  if (retest && isUuid(retest)) {
    const t = await ownedTest(user.id, retest);
    if (t) {
      const steps = await testSteps(t.id);
      initial = {
        retest_of: t.id,
        url: t.product_url,
        title: `${t.title} · re-test`,
        product_name: t.product_name,
        summary: t.summary,
        tester_profile: t.tester_profile,
        learning_goals: t.learning_goals,
        category: t.category,
        platform: t.platform as CreateInitial["platform"],
        join_options: t.join_options.filter((j) => j.url).map((j) => ({ kind: j.kind as "web", url: j.url! })),
        target_filters: t.target_filters as CreateInitial["target_filters"],
        spots: t.spots,
        feedback_pool: t.feedback_pool,
        first_finder_bonus: t.first_finder_bonus,
        reward_type: t.reward_type,
        perk_description: t.perk_description,
        perk_value_eur: Number(t.perk_value_eur),
        est_minutes: t.est_minutes,
        days: t.days,
        steps: steps.map((s) => ({ label: s.label, description: s.description, credits: s.credits, verification: s.verification as "sdk", sdk_event: s.sdk_event ?? `step_${s.ord}`, day_offset: s.day_offset })),
      };
    }
  }
  return (
    <FounderShell user={user} title={initial ? "Re-test your fix" : "New test"}>
      <CreateForm initial={initial} />
    </FounderShell>
  );
}
