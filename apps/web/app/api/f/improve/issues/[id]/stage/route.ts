import { z } from "zod";
import { route, apiUser, body, json, uuidParam, HttpError } from "@/lib/http";
import { ownedImproveIssue } from "@/lib/improve-access";
import { q } from "@/lib/db";

type Ctx = { params: Promise<{ id: string }> };
const Body = z.object({ stage: z.enum(["found", "drafted", "retesting", "verified"]) });

/** Move an issue through the pipeline. "PR open" is only set by the PR route (needs GitHub). */
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "founder");
  const id = uuidParam((await params).id);
  const { stage } = await body(req, Body, 1000);
  const it = await ownedImproveIssue(id, user.id);
  await q("UPDATE improve_issues SET stage = $2, updated_at = now() WHERE id = $1", [id, stage]);
  if (stage === "retesting") {
    const testId = it.issue_test_id ?? it.latest_test_id;
    if (!testId) throw new HttpError(409, "No test to re-run yet. Create a test first.");
    return json({ ok: true, next: `/f/tests/new?retest=${testId}` });
  }
  return json({ ok: true });
});
