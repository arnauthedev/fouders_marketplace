import { redirect } from "next/navigation";
import { requirePageUser } from "@/lib/auth";
import { one } from "@/lib/db";

export default async function FounderHome() {
  const user = await requirePageUser("founder", "/f");
  const latest = await one<{ id: string }>("SELECT id FROM tests WHERE founder_id = $1 ORDER BY created_at DESC LIMIT 1", [user.id]);
  redirect(latest ? `/f/tests/${latest.id}` : "/f/tests/new");
}
