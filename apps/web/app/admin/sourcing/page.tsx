import { isAdmin } from "@/lib/admin";
import { q, one } from "@/lib/db";
import { CAND_COLS, DEFAULT_OFFER, type Candidate } from "@/lib/sourcing";
import { AdminLogin } from "../admin-login";
import { Console } from "./console";

export const metadata = { title: "Sourcing", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function SourcingPage() {
  if (!(await isAdmin())) return <AdminLogin />;
  const last = await one<{ id: string; product: string; prompt: string; persona: { summary: string }; queries: string[] }>("SELECT id, product, prompt, persona, queries FROM sourcing_requests ORDER BY created_at DESC LIMIT 1");
  const candidates = last ? await q<Candidate>(`SELECT ${CAND_COLS} FROM sourcing_candidates WHERE request_id = $1 AND status <> 'deleted' ORDER BY fit_score DESC`, [last.id]) : [];
  return <Console initial={last ? { ...last, candidates } : null} defaultOffer={DEFAULT_OFFER} />;
}
