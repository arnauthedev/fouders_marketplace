import { notFound, redirect } from "next/navigation";
import { requirePageUser } from "@/lib/auth";
import { isUuid } from "@/lib/http";
import { getTest, productLink, sessionForTest } from "@/lib/live";
import { liveState } from "@/lib/live-api";
import { LiveSession } from "./live-session";

export const metadata = { title: "Live test" };
export const dynamic = "force-dynamic";

export default async function LivePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const user = await requirePageUser("tester", `/t/tests/${id}/live`);
  const session = await sessionForTest(id, user.id);
  if (!session) redirect(`/t/tests/${id}`);
  if (session.status === "feedback" || session.status === "done") redirect(`/t/tests/${id}/feedback`);
  if (session.status === "abandoned") redirect(`/t/tests/${id}`);
  const test = await getTest(id);
  if (!test) notFound();
  const state = await liveState(session.id, id);
  const join = test.join_options.find((o) => o.kind === session.join_option) ?? test.join_options[0];
  const openUrl = session.join_option === "web" || !join?.url ? productLink(test.product_url, session.id) : join.url;

  return (
    <LiveSession
      sessionId={session.id}
      testId={id}
      productName={test.product_name}
      founderName={test.founder_name || "the founder"}
      openUrl={openUrl}
      joinOption={session.join_option}
      hasConsent={session.consent?.recording === true}
      liveAt={session.live_at}
      initial={state}
    />
  );
}
