import { z } from "zod";
import { route, json, body, apiUser, HttpError } from "@/lib/http";
import { rateLimit } from "@/lib/ratelimit";
import { draftTest } from "@/lib/ai/draft";

const Body = z.object({ url: z.string().trim().min(4).max(500), note: z.string().max(1500).default("") });

export const POST = route(async (req) => {
  const user = await apiUser(req, "founder");
  const { url, note } = await body(req, Body, 6000);
  await rateLimit(`draft:${user.id}`, 12, 3600);
  try {
    return json(await draftTest(url, note));
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    // URL validation messages are safe to show; provider errors are not.
    if (/link|address|credentials|describe|read that page/i.test(msg) && !/HTTP/.test(msg)) throw new HttpError(400, msg);
    console.error("[draft]", msg.slice(0, 200));
    throw new HttpError(502, "The AI draft failed. Try again, or fill the steps in yourself.");
  }
});
