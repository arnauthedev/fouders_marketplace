import { z } from "zod";
import { route, json, body, apiUser, uuidParam, HttpError } from "@/lib/http";
import { ownedTest } from "@/lib/founder-queries";
import { askResults } from "@/lib/ai/findings";
import { rateLimit } from "@/lib/ratelimit";

type Ctx = { params: Promise<{ id: string }> };
const Body = z.object({ question: z.string().trim().min(3).max(400) });
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "founder");
  const id = uuidParam((await params).id);
  const { question } = await body(req, Body, 2000);
  if (!(await ownedTest(user.id, id))) throw new HttpError(404, "Not found");
  await rateLimit(`ask:${user.id}`, 30, 3600);
  try {
    return json({ answer: await askResults(id, question) });
  } catch (e) {
    console.error("[ask]", e instanceof Error ? e.message.slice(0, 200) : e);
    throw new HttpError(502, "Couldn't answer right now. Try again.");
  }
});
