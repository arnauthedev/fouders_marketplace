import { route, apiUser, json, uuidParam } from "@/lib/http";
import { acceptMatch } from "@/lib/engine/lifecycle";

type Ctx = { params: Promise<{ id: string }> };
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "tester");
  const { testId } = await acceptMatch(uuidParam((await params).id), user.id);
  return json({ next: `/t/tests/${testId}/live` });
});
