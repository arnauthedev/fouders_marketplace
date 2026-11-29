import { z } from "zod";
import { route, json, body } from "@/lib/http";
import { one } from "@/lib/db";
import { assertAdmin } from "@/lib/admin";
import { rateLimit } from "@/lib/ratelimit";
import { planRequest, searchCandidates } from "@/lib/sourcing";

export const maxDuration = 120;

export const POST = route(async (req) => {
  await assertAdmin(req);
  await rateLimit("admin-search", 20, 3600);
  const { product, prompt } = await body(req, z.object({ product: z.string().trim().min(1).max(100), prompt: z.string().trim().min(20, "Describe who you need in a sentence or two").max(2000) }), 6000);
  const plan = await planRequest(prompt);
  const reqRow = await one<{ id: string }>(
    "INSERT INTO sourcing_requests (product, prompt, persona, queries) VALUES ($1,$2,$3,$4) RETURNING id",
    [product, prompt, JSON.stringify(plan.persona), plan.queries],
  );
  const candidates = await searchCandidates(reqRow!.id, plan.persona, plan.queries);
  return json({ requestId: reqRow!.id, persona: plan.persona, queries: plan.queries, candidates });
});
