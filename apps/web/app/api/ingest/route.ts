import type { NextRequest } from "next/server";
import { z } from "zod";
import { q } from "@/lib/db";
import { insertEvents, type EventRow } from "@/lib/ch";
import { markStepVerified } from "@/lib/session-core";
import { rateLimit, clientIp } from "@/lib/ratelimit";
import { HttpError } from "@/lib/http";
import {
  CORS_HEADERS, productByKey, validSession, userHash, assignVariant, assignKeyFor, countryFrom, readSmallJson, sdkJson,
} from "@/lib/sdk-server";

// Public SDK ingest (D21). Called from founders' sites: no cookies, CORS *, product derived from sdk_key.
const MAX_BYTES = 64_000;
const Prop = z.union([z.string().max(120), z.number().finite(), z.boolean()]);
const Event = z.object({
  type: z.enum(["page", "click", "rage_click", "error", "step", "custom", "release"]),
  name: z.string().trim().min(1).max(120),
  props: z.record(z.string().max(40), Prop).optional().default({}),
  ts: z.string().datetime().optional(),
  path: z.string().max(200).optional(),
  bot: z.number().min(0).max(1).optional(),
});
const Body = z.object({
  key: z.string().max(90),
  uid: z.string().min(4).max(120),
  session: z.string().max(60).optional(),
  sdk: z.string().max(20).optional(),
  events: z.array(Event).min(1).max(50),
});

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(req: NextRequest) {
  try {
    const data = Body.parse(await readSmallJson(req, MAX_BYTES));
    const product = await productByKey(data.key);
    if (!product) return sdkJson({ error: "Unknown key" }, 401);
    await rateLimit(`ingest:${product.id}:${clientIp(req.headers)}`, 300, 60);

    const session = await validSession(product.id, data.session);
    const audience = session ? "tester" : "real";
    const uhash = userHash(product.id, data.uid, session);
    const testId = session?.test_id ?? product.latest_test_id ?? "";
    const country = countryFrom(req.headers);
    const ua = (req.headers.get("user-agent") ?? "").slice(0, 400);
    const now = Date.now();

    // Experiments whose goal is one of these step/custom names → conversion events.
    const goalNames = [...new Set(data.events.filter((e) => e.type === "step" || e.type === "custom").map((e) => e.name))];
    const goals = goalNames.length
      ? await q<{ key: string; variants: string[]; goal_step: string }>(
          "SELECT key, variants, goal_step FROM experiments WHERE product_id = $1 AND status = 'running' AND goal_step = ANY($2::text[])",
          [product.id, goalNames],
        )
      : [];

    const rows: EventRow[] = [];
    for (const [i, e] of data.events.entries()) {
      // Clamp client timestamps to the last 24 h / no future, so a site can't backfill or forge history.
      // Events without ts keep their batch order (1 ms apart), so detected stages come out in the order they happened.
      const t = e.ts ? Date.parse(e.ts) : now - (data.events.length - i);
      const ts = new Date(Math.min(now, Math.max(now - 86_400_000, Number.isFinite(t) ? t : now))).toISOString();
      const base = {
        ts, test_id: testId, session_id: session?.id ?? "", tester_id_hash: uhash, source: "sdk" as const,
        user_agent: ua, bot_score: e.bot ?? 0, audience: audience as "tester" | "real", country, is_sample: product.is_sample,
      };
      rows.push({ ...base, type: e.type, name: e.name, props: { ...e.props, product_id: product.id, path: e.path ?? "" } });
      for (const g of goals.filter((g) => g.goal_step === e.name)) {
        const variant = assignVariant(assignKeyFor(data.uid, session), g.key, g.variants);
        rows.push({ ...base, type: "conversion", name: g.key, props: { variant, goal: g.goal_step, product_id: product.id } });
      }
    }
    await insertEvents(rows);

    // Steps from a valid tester session are verified by the SDK event (credits lock in).
    const steps: Record<string, { verified: boolean; credits: number; first: boolean }> = {};
    if (session) {
      for (const e of data.events.filter((e) => e.type === "step")) {
        if ((e.bot ?? 0) >= 0.8) continue; // bot-like events never verify a step
        const r = await markStepVerified({ sessionId: session.id, sdkEvent: e.name, by: "sdk", evidence: { sdk_ts: e.ts ?? null, props: e.props } });
        steps[e.name] = r ? { verified: true, credits: r.credits, first: !r.already } : { verified: false, credits: 0, first: false };
      }
    }

    const release = data.events.find((e) => e.type === "release");
    if (release) {
      await q("UPDATE products SET last_release = $2 WHERE id = $1", [product.id, release.name]);
      // D23: a deploy triggers a new analysis on the continuous plan (module owned by the Improve work).
      import("@/lib/improve-trigger")
        .then((m) => m.onRelease(product.id, release.name))
        .catch((err) => console.warn("[ingest] release trigger failed:", err instanceof Error ? err.message : err));
    }

    return sdkJson({ ok: true, accepted: data.events.length, audience, steps });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : (e as { status?: number })?.status;
    if (status) return sdkJson({ error: (e as Error).message }, status);
    if (e && typeof e === "object" && "issues" in e) return sdkJson({ error: "Invalid events" }, 400);
    console.error("[ingest]", e instanceof Error ? e.message : e);
    return sdkJson({ error: "Ingest failed" }, 500);
  }
}
