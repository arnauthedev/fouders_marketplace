import { z } from "zod";
import { route, apiUser, body, json, HttpError } from "@/lib/http";
import { ownedProduct } from "@/lib/improve-access";
import { runAnalysis, PlanLimitError } from "@/lib/ai/improve";
import { rateLimit } from "@/lib/ratelimit";

export const maxDuration = 120;
const Body = z.object({ productId: z.string().uuid() });

/** "Run analysis now" (D23). Free plan: one per test; subscription: any time. */
export const POST = route(async (req) => {
  const user = await apiUser(req, "founder");
  const { productId } = await body(req, Body, 2000);
  await ownedProduct(productId, user.id);
  await rateLimit(`improve:analyze:${user.id}`, 6, 3600);
  try {
    const r = await runAnalysis(productId, "manual");
    return json(r);
  } catch (e) {
    if (e instanceof PlanLimitError) throw new HttpError(402, e.message);
    throw e;
  }
});
