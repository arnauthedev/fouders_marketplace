import { route, apiUser, json, uuidParam } from "@/lib/http";
import { ownedImproveIssue } from "@/lib/improve-access";
import { draftFix } from "@/lib/ai/improve";
import { rateLimit } from "@/lib/ratelimit";

export const maxDuration = 120;
type Ctx = { params: Promise<{ id: string }> };

/** AI fix draft: Gemini reads relevant files (read-only) and proposes a plan + diff. Nothing is written to the repo. */
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "founder");
  const id = uuidParam((await params).id);
  await ownedImproveIssue(id, user.id);
  await rateLimit(`improve:draft:${user.id}`, 20, 3600);
  return json(await draftFix(id));
});
