import { route, apiUser, json } from "@/lib/http";
import { q } from "@/lib/db";
import { abResults } from "@/lib/ab";

// Founder: list experiments of their products with Bayesian results (testers vs real users).
export const GET = route(async (req) => {
  const user = await apiUser(req, "founder");
  const product = req.nextUrl.searchParams.get("product");
  const rows = await q<{ id: string; product_id: string; product_name: string; key: string; variants: string[]; goal_step: string | null; status: string; created_at: string }>(
    `SELECT e.id, e.product_id, p.name AS product_name, e.key, e.variants, e.goal_step, e.status, e.created_at
     FROM experiments e JOIN products p ON p.id = e.product_id
     WHERE p.founder_id = $1 AND ($2::uuid IS NULL OR p.id = $2::uuid)
     ORDER BY e.created_at DESC LIMIT 50`,
    [user.id, product && /^[0-9a-f-]{36}$/i.test(product) ? product : null],
  );
  const experiments = await Promise.all(rows.map(async (r) => ({ ...r, results: await abResults(r.product_id, r.key) })));
  return json({ experiments });
});
