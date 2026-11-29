import "server-only";
import { one } from "./db";
import { HttpError } from "./http";

/** Ownership checks for HImprove routes: 404 for anything the founder doesn't own. */
export async function ownedProduct(productId: string, founderId: string) {
  const p = await one<{ id: string; subscription: string }>("SELECT id, subscription FROM products WHERE id = $1 AND founder_id = $2", [productId, founderId]);
  if (!p) throw new HttpError(404, "Not found");
  return p;
}
export async function ownedImproveIssue(id: string, founderId: string) {
  const it = await one<{ id: string; product_id: string; stage: string; issue_test_id: string | null; latest_test_id: string | null }>(
    `SELECT ii.id, ii.product_id, ii.stage, i.test_id AS issue_test_id,
            (SELECT t.id FROM tests t WHERE t.product_id = ii.product_id ORDER BY t.created_at DESC LIMIT 1) AS latest_test_id
     FROM improve_issues ii JOIN products p ON p.id = ii.product_id LEFT JOIN issues i ON i.id = ii.issue_id
     WHERE ii.id = $1 AND p.founder_id = $2`,
    [id, founderId],
  );
  if (!it) throw new HttpError(404, "Not found");
  return it;
}
