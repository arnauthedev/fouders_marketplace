import type { NextRequest } from "next/server";
import { z } from "zod";
import { one, q } from "@/lib/db";
import { insertEvents } from "@/lib/ch";
import { rateLimit, clientIp } from "@/lib/ratelimit";
import { HttpError } from "@/lib/http";
import {
  CORS_HEADERS, productByKey, validSession, userHash, assignVariant, assignKeyFor, countryFrom, readSmallJson, sdkJson,
} from "@/lib/sdk-server";

// Public A/B assignment (D22): sticky 50/50 by hash(user + key); auto-creates the experiment; logs an exposure.
const Name = z.string().trim().regex(/^[A-Za-z0-9_.-]{1,60}$/);
const Body = z.object({
  key: z.string().max(90),
  uid: z.string().min(4).max(120),
  session: z.string().max(60).optional(),
  experiment: Name,
  variants: z.array(z.string().trim().regex(/^[A-Za-z0-9_-]{1,24}$/)).min(2).max(4),
  goal: Name.optional(),
});

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(req: NextRequest) {
  try {
    const data = Body.parse(await readSmallJson(req, 8_000));
    const product = await productByKey(data.key);
    if (!product) return sdkJson({ error: "Unknown key" }, 401);
    await rateLimit(`variant:${product.id}:${clientIp(req.headers)}`, 120, 60);

    // First call defines the experiment; later calls use the stored variants so assignment stays stable.
    await q(
      `INSERT INTO experiments (product_id, key, variants, goal_step) VALUES ($1, $2, $3, $4)
       ON CONFLICT (product_id, key) DO UPDATE SET goal_step = COALESCE(experiments.goal_step, EXCLUDED.goal_step)`,
      [product.id, data.experiment, [...new Set(data.variants)], data.goal ?? null],
    );
    const exp = await one<{ variants: string[]; status: string; goal_step: string | null }>(
      "SELECT variants, status, goal_step FROM experiments WHERE product_id = $1 AND key = $2",
      [product.id, data.experiment],
    );
    const variants = exp?.variants?.length ? exp.variants : data.variants;
    const session = await validSession(product.id, data.session);
    const variant = assignVariant(assignKeyFor(data.uid, session), data.experiment, variants);

    if (exp?.status === "running") {
      await insertEvents([{
        test_id: session?.test_id ?? product.latest_test_id ?? "",
        session_id: session?.id ?? "",
        tester_id_hash: userHash(product.id, data.uid, session),
        source: "sdk", type: "exposure", name: data.experiment,
        props: { variant, product_id: product.id, goal: exp.goal_step ?? "" },
        user_agent: (req.headers.get("user-agent") ?? "").slice(0, 400),
        audience: session ? "tester" : "real", country: countryFrom(req.headers), is_sample: product.is_sample,
      }]);
      if (session) {
        await q("UPDATE sessions SET variant = variant || jsonb_build_object($2::text, $3::text) WHERE id = $1", [session.id, data.experiment, variant]);
      }
    }
    return sdkJson({ variant, experiment: data.experiment, running: exp?.status === "running" });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : (e as { status?: number })?.status;
    if (status) return sdkJson({ error: (e as Error).message }, status);
    if (e && typeof e === "object" && "issues" in e) return sdkJson({ error: "Invalid request" }, 400);
    console.error("[variant]", e instanceof Error ? e.message : e);
    return sdkJson({ error: "Variant failed" }, 500);
  }
}
