import { route, apiUser, uuidParam, HttpError } from "@/lib/http";
import { ownedImproveIssue } from "@/lib/improve-access";
import { env } from "@/lib/env";

type Ctx = { params: Promise<{ id: string }> };

/** Draft PRs need read-only GitHub access (D8). Alpha never merges. Not connected tonight. */
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "founder");
  await ownedImproveIssue(uuidParam((await params).id), user.id);
  if (!env.githubToken) throw new HttpError(409, "Connect GitHub first. Until then, copy the diff and open the pull request yourself.");
  throw new HttpError(501, "This product's code is a local repository, not a GitHub repository. Connect a GitHub repo to open draft PRs.");
});
