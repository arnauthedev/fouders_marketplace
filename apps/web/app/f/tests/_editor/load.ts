import "server-only";
import { q } from "@/lib/db";
import type { TestRow } from "@/lib/founder-queries";
import type { EditorInitial } from "./test-editor";

/** Editor state from a saved test (stage ids + how many testers reached each, so reached stages can't be removed). */
export async function editorInitial(t: TestRow, opts: { retest?: boolean } = {}): Promise<EditorInitial> {
  const steps = await q<{ id: string; label: string; description: string; credits: number; verification: string; sdk_event: string | null; day_offset: number; ord: number; reached: number }>(
    `SELECT st.id, st.label, st.description, st.credits, st.verification, st.sdk_event, st.day_offset, st.ord,
            (SELECT count(*)::int FROM step_completions sc WHERE sc.step_id = st.id) AS reached
     FROM steps st WHERE st.test_id = $1 ORDER BY st.ord`,
    [t.id],
  );
  return {
    product: opts.retest ? { id: t.product_id, name: t.product_name } : { id: t.product_id, name: t.product_name },
    retest_of: opts.retest ? t.id : null,
    url: t.product_url,
    title: opts.retest ? `${t.title} · re-test` : t.title,
    product_name: t.product_name, summary: t.summary, tester_profile: t.tester_profile, learning_goals: t.learning_goals,
    category: t.category, platform: t.platform as EditorInitial["platform"],
    join_options: t.join_options.filter((j) => j.url).map((j) => ({ kind: j.kind as "web", url: j.url! })),
    target_filters: t.target_filters as EditorInitial["target_filters"],
    spots: t.spots, budget_cap_credits: t.budget_cap_credits, feedback_pool: t.feedback_pool, first_finder_bonus: t.first_finder_bonus,
    reward_type: t.reward_type, perk_description: t.perk_description, perk_value_eur: Number(t.perk_value_eur), est_minutes: t.est_minutes, days: t.days,
    steps: steps.map((s) => ({
      ...(opts.retest ? {} : { id: s.id, reached: s.reached }),
      label: s.label, description: s.description, credits: s.credits, verification: s.verification as "sdk", sdk_event: s.sdk_event ?? `stage_${s.ord}`, day_offset: s.day_offset,
    })),
  };
}
