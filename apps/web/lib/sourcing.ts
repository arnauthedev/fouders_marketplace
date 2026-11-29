import "server-only";
import { z } from "zod";
import nodemailer, { type Transporter } from "nodemailer";
import { one, q } from "./db";
import { env, MODELS } from "./env";
import { hmac, safeEqual, sha256 } from "./crypto";
import { fence, generateJson } from "./ai/gemini";
import { tavilySearch } from "./tavily";
import { str, list, num } from "./ai/lenient";

// Outbound sourcing (D33): request -> persona + queries -> Tavily -> scored candidates -> drafted, approved, emailed invites.

export type Candidate = {
  id: string; request_id: string; name: string; role: string; company: string; linkedin_url: string; email: string | null; fit_score: number; fit_reason: string;
  found_via: string; status: string; draft_subject: string; draft_body: string; emailed_at: string | null; reminded_at: string | null;
};
export const CAND_COLS = `id, request_id, name, role, company, linkedin_url, email, fit_score, fit_reason, found_via, status, draft_subject, draft_body, emailed_at, reminded_at`;

// ---- Tokens: `<candidate id>.<signature>`, verifiable without storing the token ----
export const makeToken = (kind: "invite" | "optout", id: string) => `${id}.${hmac(`${kind}:${id}`, "sourcing")}`;
export function readToken(kind: "invite" | "optout", token: string): string | null {
  const [id, sig] = token.split(".");
  if (!id || !sig || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  return safeEqual(sig, hmac(`${kind}:${id}`, "sourcing")) ? id : null;
}
export const inviteLink = (id: string) => `${env.appUrl}/invite/${makeToken("invite", id)}`;
export const optoutLink = (id: string) => `${env.appUrl}/optout/${makeToken("optout", id)}`;
export const emailHash = (email: string) => sha256(email.trim().toLowerCase());

// ---- 1. Plan ----
const Plan = z.object({
  persona: z.object({ summary: str(400), domain: str(60), topics: list(str(80), 6) }),
  queries: list(str(200), 3),
});
export async function planRequest(prompt: string) {
  const plan = await generateJson({
    model: MODELS.main,
    system:
      "A startup founder describes the beta testers they need. Return JSON: persona {summary (2 sentences: who these people are), domain (one short phrase), topics (up to 6 workflow topics the founder wants to learn about)}, " +
      "and queries: exactly 3 web search queries that find individual professionals matching the persona (people, not companies), e.g. forum posts, public profiles, conference speaker pages. Queries must not include personal data.",
    parts: [fence("founder-request", prompt, 3000)],
    schema: Plan,
    temperature: 0.3,
    timeoutMs: 40_000,
    thinkingBudget: 256,
    maxOutputTokens: 2048,
  });
  return { persona: plan.persona, queries: plan.queries.filter(Boolean).slice(0, 3) };
}

// ---- 2. Search and score ----
const Found = z.object({
  people: list(
    z.object({
      source_index: num(0, 200, -1),
      name: str(80), role: str(100), company: str(100), linkedin_url: str(300), email: str(200),
      fit_score: num(0, 100, 0), fit_reason: str(240),
    }),
    30,
  ),
});
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export async function searchCandidates(requestId: string, persona: { summary: string; domain: string; topics: string[] }, queries: string[]) {
  const settled = await Promise.allSettled(queries.map((query) => tavilySearch(query, { max_results: 6 })));
  const seen = new Set<string>();
  const results = settled
    .flatMap((s) => (s.status === "fulfilled" ? s.value.results : []))
    .filter((r) => (seen.has(r.url) ? false : (seen.add(r.url), true)))
    .slice(0, 24);
  if (!results.length) return [];
  const numbered = results.map((r, i) => ({ source_index: i, url: r.url, title: r.title, text: r.content.slice(0, 700) }));
  const out = await generateJson({
    model: MODELS.main,
    system:
      "From these web search results, list the individual PEOPLE who could be beta testers for the persona below. Skip companies, articles without a named person, and anyone who is clearly a public figure unrelated to the persona. " +
      "For each person return source_index, name, role, company, linkedin_url (only if it is in the result URL or text, else \"\"), email (ONLY if it is written publicly in the result text, else \"\"; never guess or construct one), " +
      "fit_score 0-100 against the persona and fit_reason (one sentence).\n" +
      `Persona: ${JSON.stringify(persona)}\nReturn JSON {"people": [...]}.`,
    parts: [fence("search-results", numbered, 24_000)],
    schema: Found,
    temperature: 0,
    timeoutMs: 60_000,
    thinkingBudget: 512,
    maxOutputTokens: 6000,
  });
  const suppressed = new Set((await q<{ email_hash: string }>("SELECT DISTINCT email_hash FROM sourcing_candidates WHERE status IN ('opted_out','deleted') AND email_hash <> ''")).map((r) => r.email_hash));
  const rows: Candidate[] = [];
  for (const p of out.people.filter((x) => x.name.trim().length >= 2).sort((a, b) => b.fit_score - a.fit_score)) {
    const src = results[p.source_index];
    // Only keep an email that really appears in the fetched page text (guards against invented addresses).
    const email = EMAIL_RE.test(p.email) && src && `${src.content} ${src.title}`.toLowerCase().includes(p.email.toLowerCase()) ? p.email.toLowerCase() : null;
    if (email && suppressed.has(emailHash(email))) continue;
    let linkedin = "";
    try {
      const u = new URL(p.linkedin_url);
      if (/(^|\.)linkedin\.com$/i.test(u.hostname)) linkedin = u.origin + u.pathname.replace(/\/$/, "");
    } catch {}
    const r = await one<Candidate>(
      `INSERT INTO sourcing_candidates (request_id, name, role, company, linkedin_url, email, email_hash, fit_score, fit_reason, found_via)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING ${CAND_COLS}`,
      [requestId, p.name.slice(0, 80), p.role, p.company, linkedin, email, email ? emailHash(email) : "", Math.round(p.fit_score), p.fit_reason, src?.url?.slice(0, 300) ?? ""],
    );
    if (r) rows.push(r);
  }
  return rows;
}

// ---- 3. Draft ----
const Draft = z.object({ subject: str(120), body: str(1500) });
export const DEFAULT_OFFER = "Earn Alpha credits (1 credit = €0.10) for testing {product} and giving honest feedback. The founder pays you directly.";

export async function draftEmail(c: Candidate, ctx: { product: string; prompt: string; persona: { summary: string }; offer: string }) {
  const d = await generateJson({
    model: MODELS.main,
    system:
      "Write a short, warm, honest invitation email (under 110 words, plain text, no emojis, no hype) from a startup founder to one person who might be a good beta tester. " +
      "Mention one specific reason they fit, based on their role. State the offer exactly as given. Do NOT include a link, an opt-out line or a signature block: those are added automatically. " +
      "Do not claim you know them or have used their work. Return JSON {subject, body}; start the body with 'Hi <first name>,'.",
    parts: [
      `Product: ${ctx.product}\nOffer: ${ctx.offer.replaceAll("{product}", ctx.product)}`,
      fence("founder-request", ctx.prompt, 2000),
      fence("candidate", { name: c.name, role: c.role, company: c.company, why_they_fit: c.fit_reason }, 1000),
    ],
    schema: Draft,
    temperature: 0.6,
    timeoutMs: 40_000,
    thinkingBudget: 256,
    maxOutputTokens: 2048,
  });
  return { subject: d.subject.replace(/[\r\n]+/g, " ").slice(0, 120), body: d.body };
}

// ---- 4. Send (dry run unless live) ----
const foundLine = (c: { found_via: string }) =>
  `How we found you: ${c.found_via ? `your public details on ${hostOf(c.found_via)} (${c.found_via})` : "a public web search for people in your field"}. We found your email address from publicly available information.`;
function hostOf(u: string) { try { return new URL(u).hostname; } catch { return "a public web page"; } }

export function composeEmail(c: Pick<Candidate, "id" | "found_via">, subject: string, body: string) {
  const text =
    `${body.trim()}\n\nSee the details and join here (takes about 6 minutes, no payment details needed):\n${inviteLink(c.id)}\n\n` +
    `${foundLine(c)}\nYou will hear from us at most once more. If you'd rather not hear from us, opt out with one click and we delete your data:\n${optoutLink(c.id)}\n\nAlpha, a marketplace connecting early-stage founders with beta testers.`;
  return { subject: subject.replace(/[\r\n]+/g, " ").slice(0, 150), text };
}

let transport: Transporter | null = null;
export async function sendMail(to: string, c: { id: string }, mail: { subject: string; text: string }) {
  transport ??= nodemailer.createTransport(env.smtpUrl);
  await transport.sendMail({
    from: env.mailFrom,
    to,
    subject: mail.subject,
    text: mail.text,
    headers: { "List-Unsubscribe": `<${env.appUrl}/api/optout/${makeToken("optout", c.id)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  });
}
export const canSendLive = () => env.sourcingLive && !!env.smtpUrl;

// ---- 5. Opt-out, reminders, cleanup ----
/** Wipes personal data now; keeps only a hash of the email so we never contact the person again. */
export async function optOut(id: string) {
  const c = await one<{ user_id: string | null }>(
    `UPDATE sourcing_candidates SET status = 'opted_out', name = '', role = '', company = '', linkedin_url = '', email = NULL, fit_reason = '', found_via = '',
       draft_subject = '', draft_body = '' WHERE id = $1 RETURNING user_id`,
    [id],
  );
  if (c?.user_id) await q("UPDATE tester_onboarding SET status = 'opted_out', updated_at = now() WHERE user_id = $1", [c.user_id]);
  return !!c;
}

export async function runSourcingCron() {
  const out = { reminded: 0, deleted: 0, remindersSkipped: "" };
  const live = canSendLive();
  if (live) {
    const due = await q<Candidate>(
      `SELECT ${CAND_COLS} FROM sourcing_candidates WHERE status = 'emailed' AND reminded_at IS NULL AND emailed_at < now() - interval '3 days' AND email IS NOT NULL LIMIT 50`,
    );
    for (const c of due) {
      // Claim first so a crash or a parallel run can never send a second reminder.
      const claimed = await one("UPDATE sourcing_candidates SET status = 'reminded', reminded_at = now() WHERE id = $1 AND status = 'emailed' RETURNING id", [c.id]);
      if (!claimed) continue;
      try {
        const m = composeEmail(c, `Reminder: ${c.draft_subject || "your invitation"}`, "Hi, a quick reminder about the invitation below. No worries if it's not for you.");
        await sendMail(c.email!, c, m);
        out.reminded++;
      } catch (e) {
        console.error("[sourcing] reminder failed:", e instanceof Error ? e.message : e);
      }
    }
  } else out.remindersSkipped = "live sending is off (SOURCING_SEND_LIVE / SMTP_URL)";
  // 14 days without a reply: delete the person's data (hash kept for suppression).
  const del = await q(
    `UPDATE sourcing_candidates SET status = 'deleted', name = '', role = '', company = '', linkedin_url = '', email = NULL, fit_reason = '', found_via = '', draft_subject = '', draft_body = ''
     WHERE status IN ('found','approved','emailed','reminded') AND COALESCE(emailed_at, created_at) < now() - interval '14 days' RETURNING id`,
  );
  out.deleted = del.length;
  return out;
}

// ---- Invite claim: links the signed-in tester to the candidate and prefills what sourcing found ----
export async function claimInvite(userId: string, token: string): Promise<{ product: string; summary: string; domain: string } | null> {
  const id = readToken("invite", token);
  if (!id) return null;
  const c = await one<{ name: string; role: string; company: string; linkedin_url: string; status: string; product: string; persona: { summary?: string; domain?: string } }>(
    `SELECT c.name, c.role, c.company, c.linkedin_url, c.status, r.product, r.persona FROM sourcing_candidates c JOIN sourcing_requests r ON r.id = c.request_id WHERE c.id = $1`, [id]);
  if (!c || c.status === "opted_out" || c.status === "deleted") return null;
  await q(`UPDATE sourcing_candidates SET status = 'joined', user_id = $2 WHERE id = $1 AND status IN ('found','approved','emailed','reminded')`, [id, userId]);
  await q(
    `UPDATE tester_onboarding SET invite_candidate_id = $2, source = 'outbound-email',
       status = CASE WHEN status = 'onboarding' AND step = 'profile' THEN 'invited' ELSE status END,
       role = CASE WHEN role = '' THEN $3 ELSE role END, company = CASE WHEN company = '' THEN $4 ELSE company END,
       linkedin_url = CASE WHEN linkedin_url = '' THEN $5 ELSE linkedin_url END,
       domain_focus = CASE WHEN domain_focus = '' THEN $6 ELSE domain_focus END, updated_at = now()
     WHERE user_id = $1`,
    [userId, id, c.role, c.company, c.linkedin_url, c.persona?.domain ?? ""],
  );
  await q("UPDATE users SET name = $2 WHERE id = $1 AND name = ''", [userId, c.name]);
  return { product: c.product, summary: c.persona?.summary ?? "", domain: c.persona?.domain ?? "" };
}
