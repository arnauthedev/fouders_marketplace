import { route, json, apiUser, uuidParam, HttpError } from "@/lib/http";
import { ownedTest } from "@/lib/founder-queries";
import { runFindings, PlanLimitError } from "@/lib/ai/findings";
import { rateLimit } from "@/lib/ratelimit";

type Ctx = { params: Promise<{ id: string }> };
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "founder");
  const id = uuidParam((await params).id);
  if (!(await ownedTest(user.id, id))) throw new HttpError(404, "Not found");
  await rateLimit(`findings:${user.id}`, 10, 3600);
  try {
    return json(await runFindings(id, "manual"));
  } catch (e) {
    if (e instanceof PlanLimitError) throw new HttpError(402, e.message);
    console.error("[findings]", e instanceof Error ? e.message.slice(0, 900).replace(/\s+/g, " ") : e);
    throw new HttpError(502, "The AI analysis failed. Try again in a minute.");
  }
});
