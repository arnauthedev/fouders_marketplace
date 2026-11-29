import { notFound } from "next/navigation";
import { requirePageUser } from "@/lib/auth";
import { FounderShell } from "@/components/founder-shell";
import { isUuid } from "@/lib/http";
import { one } from "@/lib/db";
import { BRIEF_COLS, matchViews, type BriefRow } from "@/lib/engine/queries";
import { BriefView } from "./brief-view";

export const metadata = { title: "Test brief" };
export const dynamic = "force-dynamic";

export default async function BriefPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requirePageUser("founder", `/f/briefs/${id}`);
  if (!isUuid(id)) notFound();
  const brief = await one<BriefRow>(`SELECT ${BRIEF_COLS} FROM test_briefs WHERE id = $1 AND founder_id = $2`, [id, user.id]);
  if (!brief) notFound();
  const matches = brief.status === "drafting" || brief.status === "confirmed" ? [] : await matchViews(id);
  return (
    <FounderShell user={user} title={brief.spec.product.name || "New test"}>
      <BriefView initial={{ brief, matches }} />
    </FounderShell>
  );
}
