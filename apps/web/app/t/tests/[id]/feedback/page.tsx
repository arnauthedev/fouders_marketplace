import { notFound, redirect } from "next/navigation";
import { requirePageUser } from "@/lib/auth";
import { isUuid } from "@/lib/http";
import { one } from "@/lib/db";
import { getTest, sessionForTest, testLanguage } from "@/lib/live";
import { liveState } from "@/lib/live-api";
import { TesterShell } from "@/components/tester-shell";
import { FeedbackClient, type DoneFeedback } from "./feedback-client";

export const metadata = { title: "Feedback" };
export const dynamic = "force-dynamic";

export default async function FeedbackPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const user = await requirePageUser("tester", `/t/tests/${id}/feedback`);
  const session = await sessionForTest(id, user.id);
  if (!session) redirect(`/t/tests/${id}`);
  if (session.status === "joined") redirect(`/t/tests/${id}/live`);
  const test = await getTest(id);
  if (!test) notFound();
  const [state, fb, profile] = await Promise.all([
    liveState(session.id, id),
    one<DoneFeedback>(
      `SELECT score::float AS score, rubric, reasons, credits, first_finder, first_finder_credits, founder_adjustment::float AS founder_adjustment, adjustment_reason
       FROM feedback WHERE session_id = $1`,
      [session.id],
    ),
    one<{ languages: string[] }>("SELECT languages FROM tester_profiles WHERE user_id = $1", [user.id]),
  ]);

  return (
    <TesterShell user={user}>
      <FeedbackClient
        sessionId={session.id}
        testId={id}
        productName={test.product_name}
        founderName={test.founder_name || "the founder"}
        lang={testLanguage(profile?.languages)}
        initial={state}
        done={session.status === "done" ? fb : null}
        hasRecording={!!session.recording_key && !session.recording_deleted}
      />
    </TesterShell>
  );
}
