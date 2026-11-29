import { route, apiUser, json, uuidParam } from "@/lib/http";
import { one } from "@/lib/db";
import { rateLimit } from "@/lib/ratelimit";
import { planRequest, searchCandidates } from "@/lib/sourcing";
import { ownBrief } from "@/lib/engine/queries";

export const maxDuration = 120;
type Ctx = { params: Promise<{ id: string }> };

/** Thin pool: run the outbound sourcing (Tavily + Gemini) for this brief. Candidates are queued for admin approval at /admin/sourcing; nobody is emailed automatically. */
export const POST = route<Ctx>(async (req, { params }) => {
  const user = await apiUser(req, "founder");
  await rateLimit(`more:${user.id}`, 5, 3600);
  const b = await ownBrief(uuidParam((await params).id), user.id);
  const s = b.spec;
  const prompt = `${s.target.role} ${s.target.domain}. Behaviours: ${s.target.behaviours.join("; ")}. Goal: ${s.goal}. Product: ${s.product.name}, ${s.product.what}`.slice(0, 1800);
  const plan = await planRequest(prompt);
  const reqRow = await one<{ id: string }>("INSERT INTO sourcing_requests (product, prompt, persona, queries) VALUES ($1,$2,$3,$4) RETURNING id", [s.product.name || "Untitled", prompt, JSON.stringify(plan.persona), plan.queries]);
  const found = await searchCandidates(reqRow!.id, plan.persona, plan.queries);
  return json({ found: found.length, note: "Queued for review in the admin sourcing console. Nobody is contacted until a person approves each email." });
});
