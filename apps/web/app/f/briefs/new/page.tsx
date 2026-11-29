import { requirePageUser } from "@/lib/auth";
import { FounderShell } from "@/components/founder-shell";
import { NewBrief } from "./new-brief";

export const metadata = { title: "New test" };
export const dynamic = "force-dynamic";

export default async function NewBriefPage() {
  const user = await requirePageUser("founder", "/f/briefs/new");
  return (
    <FounderShell user={user} title="New test: tell us about it">
      <NewBrief />
    </FounderShell>
  );
}
