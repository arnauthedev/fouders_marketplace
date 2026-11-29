// A/B evaluation (D22): Bayesian beta-binomial with a uniform Beta(1,1) prior.
//
// Event contract in ClickHouse (written by /api/sdk/variant and /api/ingest; the seed must use the same shape):
//   exposure:   type = 'exposure',   name = <experiment key>, props.variant, props.product_id, tester_id_hash = user
//   conversion: type = 'conversion', name = <experiment key>, props.variant, props.product_id, props.goal
// Results count distinct users, so duplicate exposures are harmless.

export type VariantStats = { variant: string; exposed: number; converted: number; rate: number };

export type AbVerdict = {
  control: string;
  challenger: string;
  /** P(challenger converts better than control), 0..1 */
  probBetter: number;
  /** Expected relative lift of challenger over control (e.g. 0.25 = +25%) */
  expectedLift: number;
  status: "winner" | "loser" | "keep_running" | "no_data";
  /** Human sentence for the UI. */
  recommendation: string;
  /** Rough extra users needed per variant before a call can be made (null when decided). */
  usersNeededPerVariant: number | null;
};

export type AbAudienceResult = { variants: VariantStats[]; verdict: AbVerdict };
export type AbResults = { key: string; goal: string | null; testers: AbAudienceResult; real: AbAudienceResult };

export const DECISION_THRESHOLD = 0.95;

// ---- seeded RNG + Beta sampling (stable output for the same counts) ----
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function normal(rng: () => number) {
  let u = 0;
  while (u === 0) u = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}
/** Marsaglia–Tsang gamma sampler (shape ≥ 1; our shapes are always ≥ 1 with the uniform prior). */
function gamma(shape: number, rng: () => number): number {
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x: number, v: number;
    do {
      x = normal(rng);
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = rng();
    if (u < 1 - 0.0331 * x ** 4 || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}
function beta(a: number, b: number, rng: () => number) {
  const x = gamma(a, rng);
  return x / (x + gamma(b, rng));
}

/** Monte Carlo P(B > A) and expected lift, deterministic for given counts. */
export function compareBeta(a: { exposed: number; converted: number }, b: { exposed: number; converted: number }, draws = 20_000) {
  const aA = 1 + a.converted, bA = 1 + Math.max(0, a.exposed - a.converted);
  const aB = 1 + b.converted, bB = 1 + Math.max(0, b.exposed - b.converted);
  const rng = mulberry32(a.exposed * 73856093 ^ a.converted * 19349663 ^ b.exposed * 83492791 ^ b.converted * 2654435761);
  let wins = 0;
  for (let i = 0; i < draws; i++) if (beta(aB, bB, rng) > beta(aA, bA, rng)) wins++;
  // Lift from posterior means (robust with small samples, unlike the mean of ratios).
  const meanA = aA / (aA + bA), meanB = aB / (aB + bB);
  return { probBetter: wins / draws, expectedLift: meanB / meanA - 1 };
}

/** Users per variant for ~80% power at α=0.05 to detect `relLift` on base rate p (classic approximation). */
function sampleSizeFor(p: number, relLift: number) {
  const base = Math.min(0.95, Math.max(0.02, p));
  const delta = Math.max(0.01, base * Math.abs(relLift));
  return Math.ceil((15.7 * base * (1 - base)) / (delta * delta));
}

export function verdictFor(stats: VariantStats[]): AbVerdict {
  const [ctl, chal] = stats;
  if (!ctl || !chal || ctl.exposed + chal.exposed === 0) {
    return {
      control: ctl?.variant ?? "A", challenger: chal?.variant ?? "B", probBetter: 0.5, expectedLift: 0,
      status: "no_data", recommendation: "No exposures yet. Variants are assigned the first time alpha.variant() runs.", usersNeededPerVariant: null,
    };
  }
  const { probBetter, expectedLift } = compareBeta(ctl, chal);
  const pctText = (p: number) => (p >= 99.5 ? ">99" : p <= 0.5 ? "<1" : String(Math.round(p)));
  if (probBetter >= DECISION_THRESHOLD || probBetter <= 1 - DECISION_THRESHOLD) {
    const win = probBetter >= DECISION_THRESHOLD ? chal.variant : ctl.variant;
    const p = probBetter >= DECISION_THRESHOLD ? probBetter * 100 : 100 - probBetter * 100;
    return {
      control: ctl.variant, challenger: chal.variant, probBetter, expectedLift,
      status: probBetter >= DECISION_THRESHOLD ? "winner" : "loser",
      recommendation: `Ship ${win}: ${pctText(p)}% likely to convert better.`,
      usersNeededPerVariant: null,
    };
  }
  // Not decided: estimate users needed to detect the currently observed lift (at least 20% relative).
  const pooled = (ctl.converted + chal.converted) / Math.max(1, ctl.exposed + chal.exposed);
  const need = sampleSizeFor(pooled || 0.2, Math.max(0.2, Math.abs(expectedLift)));
  // If the classic estimate is already met, ask for ~50% more data (at least 5 users) before calling it.
  const have = Math.min(ctl.exposed, chal.exposed);
  const more = need > have ? need - have : Math.max(5, Math.ceil(have / 2));
  return {
    control: ctl.variant, challenger: chal.variant, probBetter, expectedLift, status: "keep_running",
    recommendation: `Keep running: ${pctText(probBetter * 100)}% likely ${chal.variant} is better. About ${more} more users per variant needed.`,
    usersNeededPerVariant: more,
  };
}

function toStats(variants: string[], rows: { v: string; exposed: number; converted: number }[]): VariantStats[] {
  return variants.map((variant) => {
    const r = rows.find((x) => x.v === variant);
    const exposed = Number(r?.exposed ?? 0), converted = Math.min(Number(r?.converted ?? 0), exposed);
    return { variant, exposed, converted, rate: exposed ? converted / exposed : 0 };
  });
}

/** Results for one experiment, separately for Alpha testers and the founder's real users (server only). */
export async function abResults(productId: string, key: string): Promise<AbResults> {
  const { one } = await import("./db");
  const { chQuery } = await import("./ch");
  const exp = await one<{ variants: string[]; goal_step: string | null }>(
    "SELECT variants, goal_step FROM experiments WHERE product_id = $1 AND key = $2",
    [productId, key],
  );
  const variants = exp?.variants?.length ? exp.variants : ["A", "B"];
  const rows = await chQuery<{ audience: string; v: string; exposed: string; converted: string }>(
    `WITH exposed AS (
       SELECT audience, tester_id_hash AS u, any(JSONExtractString(props, 'variant')) AS v
       FROM events
       WHERE type = 'exposure' AND name = {key:String} AND JSONExtractString(props, 'product_id') = {pid:String} AND bot_score < 0.8
       GROUP BY audience, u
     ),
     converted AS (
       SELECT DISTINCT audience, tester_id_hash AS u
       FROM events
       WHERE type = 'conversion' AND name = {key:String} AND JSONExtractString(props, 'product_id') = {pid:String} AND bot_score < 0.8
     )
     SELECT e.audience AS audience, e.v AS v, count() AS exposed,
            countIf((e.audience, e.u) IN (SELECT audience, u FROM converted)) AS converted
     FROM exposed e GROUP BY e.audience, e.v`,
    { key, pid: productId },
  );
  const pick = (aud: string) => rows.filter((r) => r.audience === aud).map((r) => ({ v: r.v, exposed: Number(r.exposed), converted: Number(r.converted) }));
  const testers = toStats(variants, pick("tester"));
  const real = toStats(variants, pick("real"));
  return { key, goal: exp?.goal_step ?? null, testers: { variants: testers, verdict: verdictFor(testers) }, real: { variants: real, verdict: verdictFor(real) } };
}
