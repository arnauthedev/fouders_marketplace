import { route, apiUser, uuidParam, json } from "@/lib/http";
import { ownSession } from "@/lib/live";
import { liveState } from "@/lib/live-api";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "tester");
  const s = await ownSession(uuidParam((await params).id), user.id);
  return json(await liveState(s.id, s.test_id), { headers: { "cache-control": "no-store" } });
});
