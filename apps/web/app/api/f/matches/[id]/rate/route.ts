import { z } from "zod";
import { route, apiUser, body, json, uuidParam } from "@/lib/http";
import { rateMatch } from "@/lib/engine/lifecycle";

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "founder");
  const b = await body(req, z.object({ rating: z.number().int().min(1).max(5), tags: z.array(z.enum(["specific", "honest", "articulate", "on-target", "fast", "vague", "off-topic"])).max(5).default([]), note: z.string().trim().max(500).default("") }), 3000);
  await rateMatch(uuidParam((await params).id), user.id, b);
  return json({ ok: true });
});
