import { z } from "zod";
import { route, json, body, apiUser, HttpError } from "@/lib/http";
import { checkProductUrl } from "@/lib/ai/draft";
import { findOrCreateProduct } from "@/lib/sdk-detect";
import { httpUrl } from "@/lib/test-input";
import { rateLimit } from "@/lib/ratelimit";

// Registers (or finds) the founder's product from its link, so the SDK key exists before the first test (D32).
const Body = z.object({ url: httpUrl, name: z.string().trim().max(60).optional() });
export const POST = route(async (req) => {
  const user = await apiUser(req, "founder");
  const b = await body(req, Body, 2000);
  await rateLimit(`product:${user.id}`, 60, 3600);
  try { checkProductUrl(b.url); } catch (e) { throw new HttpError(400, e instanceof Error ? e.message : "Invalid link"); }
  const host = new URL(b.url).hostname.replace(/^www\./, "");
  const name = b.name || (host.split(".")[0] ? host.split(".")[0][0].toUpperCase() + host.split(".")[0].slice(1) : "My product");
  const p = await findOrCreateProduct(user.id, b.url, name);
  return json({ id: p.id, name: p.name, url: p.url, sdk_key: p.sdk_key });
});
