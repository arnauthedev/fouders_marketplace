import { z } from "zod";
import { route, apiUser, uuidParam, json, body } from "@/lib/http";
import { rateLimit } from "@/lib/ratelimit";
import { submitFeedback } from "@/lib/issues";

type Ctx = { params: Promise<{ id: string }> };
const Body = z.object({
  text: z.string().max(6000).default(""),
  turns: z.array(z.object({ role: z.enum(["ai", "tester"]), text: z.string().max(2000) })).max(24).default([]),
  mode: z.enum(["voice", "text"]),
});

/** Final feedback: Gemini scores it on the four rules, merges it into issues, first-finder bonus, credits settle. */
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "tester");
  const id = uuidParam((await params).id);
  await rateLimit(`feedback:${id}`, 6, 600);
  const b = await body(req, Body, 60_000);
  const words = (b.text + " " + b.turns.filter((t) => t.role === "tester").map((t) => t.text).join(" ")).trim().split(/\s+/).filter(Boolean).length;
  if (words < 3) return json({ error: "Tell us a bit more first: what got in your way?" }, 400);
  return json(await submitFeedback({ sessionId: id, testerId: user.id, text: b.text, turns: b.turns, mode: b.mode }));
});
