import "server-only";
import { z } from "zod";
import { fence, generateJson } from "./gemini";
import { MODELS } from "../env";
import { tavilyExtract } from "../tavily";
import { SENIORITY } from "../onboarding-options";

// Gemini/Tavily helpers for tester onboarding (D33). Every function has a timeout and resolves to null on failure:
// a failed AI call must never block a tester, the caller falls back to manual entry.

const Profile = z.object({
  name: z.string().max(80).default(""),
  role: z.string().max(100).default(""),
  company: z.string().max(100).default(""),
  seniority: z.string().max(40).default(""),
  skills: z.array(z.string().max(40)).max(12).default([]),
  domain: z.string().max(60).default(""),
});
export type ExtractedProfile = z.infer<typeof Profile>;

const clean = (s: string) => s.replace(/[<>]/g, "").trim();

export async function extractProfile(linkedinUrl: string): Promise<ExtractedProfile | null> {
  try {
    const page = await tavilyExtract(linkedinUrl);
    const text = page?.raw_content ?? "";
    // LinkedIn often serves a login wall instead of the profile; too little text means nothing to read.
    if (text.length < 200 || /sign in to view|join now to view/i.test(text.slice(0, 600))) return null;
    const out = await generateJson({
      model: MODELS.fast,
      system:
        "Extract a person's professional profile from the text of their public profile page. Return JSON with name, role (current job title), company (current employer), " +
        `seniority (exactly one of: ${SENIORITY.join(", ")}, or "" if unclear), skills (up to 12 short skills), domain (one word or short phrase for their industry, e.g. fintech, health, devtools). ` +
        "Use an empty string for anything the text does not state. Never guess.",
      parts: [fence("profile-page", text, 12_000)],
      schema: Profile,
      temperature: 0,
      timeoutMs: 20_000,
      thinkingBudget: 256,
      maxOutputTokens: 2048,
    });
    const p = { ...out, name: clean(out.name), role: clean(out.role), company: clean(out.company), skills: out.skills.map(clean).filter(Boolean) };
    if (!SENIORITY.includes(p.seniority)) p.seniority = "";
    return p.role || p.company || p.skills.length ? p : null;
  } catch (e) {
    console.error("[onboarding] extract failed:", e instanceof Error ? e.message : e);
    return null;
  }
}

const Domains = z.object({ domains: z.array(z.string().max(40)).max(3) });
/** Tags the tester's industry domain(s), e.g. fintech, health, devtools. */
export async function tagDomains(input: { role: string; company: string; skills: string[]; focus: string }): Promise<string[] | null> {
  try {
    const out = await generateJson({
      model: MODELS.fast,
      system: "Tag which industry domains this person works in or knows best. Return JSON {\"domains\": [...]} with 1 to 3 short lowercase tags such as fintech, health, devtools, edtech, ecommerce, hr, climate, productivity, security, media. Use [] if unclear.",
      parts: [fence("tester-profile", input, 2000)],
      schema: Domains,
      temperature: 0,
      timeoutMs: 12_000,
      thinkingBudget: 256,
      maxOutputTokens: 1024,
    });
    return [...new Set(out.domains.map((d) => d.toLowerCase().replace(/[^a-z0-9 &/-]/g, "").trim()).filter(Boolean))];
  } catch (e) {
    console.error("[onboarding] domain tag failed:", e instanceof Error ? e.message : e);
    return null;
  }
}

const Score = z.object({ score: z.number().int().min(1).max(5), reason: z.string().max(240) });
/** Scores sample-task feedback 1-5 on specificity and usefulness, with a one-line reason. */
export async function scoreSample(response: string): Promise<{ score: number; reason: string } | null> {
  try {
    return await generateJson({
      model: MODELS.fast,
      system:
        "A tester wrote feedback on a sign-up screen (email field, password field with the rule '12+ characters, 1 symbol', a 'Create account' button, a faint 'Skip for now' link, " +
        "the promise 'Free for 14 days. No credit card.'). Score the feedback 1 to 5 for specificity and usefulness to a founder: 1 = vague or off-topic, 3 = some concrete points, 5 = specific, reproducible and actionable. " +
        "Return JSON {\"score\": integer 1-5, \"reason\": one sentence}.",
      parts: [fence("tester-feedback", response, 4000)],
      schema: Score,
      temperature: 0,
      timeoutMs: 15_000,
      thinkingBudget: 256,
      maxOutputTokens: 1024,
    });
  } catch (e) {
    console.error("[onboarding] sample scoring failed:", e instanceof Error ? e.message : e);
    return null;
  }
}
