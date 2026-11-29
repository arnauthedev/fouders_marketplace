import "server-only";
import { z } from "zod";
import { generateJson, fence } from "./gemini";
import { tavilySearch } from "../tavily";
import { env, MODELS } from "../env";

// HCreate: paste a link → Tavily reads the product and its market → Gemini drafts the test (SPEC §3.1).

const DEMO_ORIGINS = new Set(["http://127.0.0.1:3100", "http://localhost:3100"]);

/** Only public http(s) URLs go to Tavily. The local demo app (Noteflow) is allowed but never fetched. */
export function checkProductUrl(raw: string): { url: URL; isDemo: boolean } {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error("Enter a full link, starting with https://");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Only http and https links work");
  if (url.username || url.password) throw new Error("Links with credentials are not allowed");
  if (DEMO_ORIGINS.has(url.origin)) return { url, isDemo: true };
  const h = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const privateHost =
    h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal") ||
    /^(127\.|10\.|0\.|169\.254\.|192\.168\.)/.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
    h === "::1" || /^f[cd][0-9a-f]{2}:/.test(h) || /^fe80:/.test(h) || !h.includes(".");
  if (privateHost) throw new Error("That link points to a private address. Use the public link testers will open.");
  return { url, isDemo: false };
}

async function extractWithImages(url: string): Promise<{ text: string; image: string | null }> {
  const r = await fetch("https://api.tavily.com/extract", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${env.tavilyKey}` },
    body: JSON.stringify({ urls: [url], extract_depth: "basic", include_images: true }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!r.ok) throw new Error(`Tavily extract HTTP ${r.status}`);
  const j = await r.json();
  const first = j.results?.[0];
  const images: string[] = (first?.images ?? []).filter((s: unknown) => typeof s === "string" && /^https:\/\//.test(s as string) && !/\.svg(\?|$)/i.test(s as string));
  return { text: String(first?.raw_content ?? "").slice(0, 24_000), image: images[0] ?? null };
}

export const DraftSchema = z.object({
  product_name: z.string().min(1).max(60),
  summary: z.string().min(10).max(900),
  research_note: z.string().max(500).default(""),
  competitors: z.array(z.string().max(60)).max(6).default([]),
  category: z.string().max(40).default("general"),
  platform: z.enum(["web", "ios", "android", "desktop"]).default("web"),
  tester_profile: z.string().max(400),
  audience_tags: z.array(z.string().max(40)).max(6).default([]),
  skills: z.array(z.string().max(30)).max(6).default([]),
  languages: z.array(z.string().max(5)).max(5).default(["en"]),
  learning_goals: z.array(z.string().max(160)).min(1).max(5),
  est_minutes: z.number().int().min(5).max(240),
  days: z.number().int().min(1).max(14).default(1),
  steps: z
    .array(
      z.object({
        label: z.string().min(2).max(80),
        description: z.string().max(240).default(""),
        credits: z.number().int().min(1).max(500),
        verification: z.enum(["recording", "sdk"]),
        sdk_event: z.string().regex(/^[a-z][a-z0-9_]{1,40}$/),
        day_offset: z.number().int().min(0).max(13).default(0),
      }),
    )
    .min(3)
    .max(6),
  feedback_pool: z.number().int().min(0).max(500),
  first_finder_bonus: z.number().int().min(0).max(300),
});
export type Draft = z.infer<typeof DraftSchema> & { cover_image: string | null; sources: { title: string; url: string }[]; read_pages: number; took_ms: number };

const SYSTEM = `You help founders set up a paid user test on Alpha, a marketplace where real testers use a product step by step.
Testers earn credits (1 credit = €0.10) for every step they really reach plus feedback credits scored on usefulness.
From the product page and market research, draft the test as JSON with exactly these keys:
product_name, summary (one paragraph: what it is, who it is for, the closest alternatives and what users complain about there),
research_note (one sentence on what to check because of the competitors), competitors (names), category (one or two words),
platform (web|ios|android|desktop), tester_profile (one or two sentences: the ideal tester), audience_tags (short phrases),
skills (from: finds bugs, design eye, copywriting, accessibility, power user, first-time user, developer, student, business user),
languages (ISO 639-1 codes), learning_goals (2-4 questions the founder wants answered, e.g. "Is onboarding clear?"),
est_minutes (honest total minutes for all steps incl. feedback), days (1, or 2 if a step needs a return visit),
steps (4-6 concrete things a tester must reach inside the product, in order; each: label (imperative, short), description,
credits, verification ("sdk" if it is an in-app action an SDK event can confirm, otherwise "recording"),
sdk_event (snake_case past tense, e.g. signed_up, imported_note), day_offset (0, or 1 for a day-2 return step)),
feedback_pool (max feedback credits per tester), first_finder_bonus (credits for the first tester to report a new issue).
Budget guidance: a tester should earn about €0.15-€0.25 per minute in total; steps get ~55%, feedback pool ~35%, first-finder bonus ~10%.
Weight credits toward harder or later steps. Never invent features the page does not support; if unsure keep steps generic (sign up, try the core action, return).`;

export async function draftTest(rawUrl: string, founderNote = ""): Promise<Draft> {
  const t0 = Date.now();
  const { url, isDemo } = checkProductUrl(rawUrl);
  let page = "";
  let image: string | null = null;
  let sources: { title: string; url: string }[] = [];
  let market = "";
  if (!isDemo) {
    const [ex, search] = await Promise.allSettled([
      extractWithImages(url.href),
      tavilySearch(`${url.hostname.replace(/^www\./, "")} alternatives competitors reviews complaints`, { max_results: 5, include_answer: true }),
    ]);
    if (ex.status === "fulfilled") ({ text: page, image } = ex.value);
    if (search.status === "fulfilled") {
      sources = search.value.results.map((r) => ({ title: r.title.slice(0, 120), url: r.url }));
      market = [search.value.answer, ...search.value.results.map((r) => `${r.title}: ${r.content}`)].join("\n").slice(0, 8000);
    }
    if (!page && !market && !founderNote) throw new Error("Could not read that page. Add a short description of the product and try again.");
  }
  const draft = await generateJson({
    model: MODELS.main,
    system: SYSTEM,
    temperature: 0.4,
    maxOutputTokens: 12000,
    thinkingBudget: 512,
    timeoutMs: 60_000,
    schema: DraftSchema,
    parts: [
      `Product link: ${url.href}${isDemo ? " (local demo app; not fetched)" : ""}`,
      founderNote ? fence("founder_description", founderNote, 2000) : "",
      page ? fence("product_page", page, 20_000) : "No page text available.",
      market ? fence("market_research", market, 8000) : "No market research available.",
    ].filter(Boolean),
  });
  // Unique, valid SDK event ids.
  const seen = new Set<string>();
  draft.steps = draft.steps.map((s, i) => {
    let id = s.sdk_event;
    while (seen.has(id)) id = `${s.sdk_event}_${i + 1}`;
    seen.add(id);
    return { ...s, sdk_event: id };
  });
  return { ...draft, cover_image: image, sources, read_pages: (page ? 1 : 0) + sources.length, took_ms: Date.now() - t0 };
}

export { honestyRules, type HonestyInput, type HonestyResult } from "../honesty";
import type { HonestyInput } from "../honesty";

const SanitySchema = z.object({ ok: z.boolean(), problems: z.array(z.string().max(240)).max(4).default([]) });

/** Gemini sanity check on top of the rules: realistic time per step, no misleading step text. Fails open to the rules. */
export async function honestyAi(i: HonestyInput & { title: string; summary: string }): Promise<string[]> {
  try {
    const r = await generateJson({
      model: MODELS.fast,
      system:
        "You check paid user-test offers for honesty before testers see them. Flag only clear problems: total time unrealistically low for the steps, " +
        "steps that promise earnings or outcomes that are misleading, or steps that ask for payment, personal documents or anything unsafe. " +
        'Reply JSON {"ok": boolean, "problems": string[]} with short plain-English problems addressed to the founder. If fine, ok=true and problems=[].',
      temperature: 0,
      maxOutputTokens: 3000,
      timeoutMs: 20_000,
      schema: SanitySchema,
      parts: [fence("offer", { title: i.title, summary: i.summary, est_minutes: i.est_minutes, days: i.days, steps: i.steps.map((s) => s.label) }, 4000)],
    });
    return r.ok ? [] : r.problems;
  } catch {
    return [];
  }
}
