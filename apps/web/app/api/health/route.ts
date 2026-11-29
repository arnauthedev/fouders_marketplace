import { env } from "@/lib/env";

// Public, no secrets: which build is live and which storage it uses (deploy checks).
// ?mail=1 asks Brevo whether the API key works from this server (no email is sent; only status + Brevo's message).
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const out: Record<string, unknown> = { ok: true, commit: (process.env.RENDER_GIT_COMMIT ?? "local").slice(0, 7), storage: env.storageDriver, env: process.env.NODE_ENV };
  if (new URL(req.url).searchParams.get("mail") === "1") {
    out.mail = { brevo_key: !!env.brevoApiKey, smtp_url: !!env.smtpUrl, from_set: !!env.mailFrom };
    if (env.brevoApiKey) {
      const r = await fetch("https://api.brevo.com/v3/account", { headers: { "api-key": env.brevoApiKey, accept: "application/json" }, signal: AbortSignal.timeout(10_000) }).catch((e) => e as Error);
      if (r instanceof Error) out.brevo = { error: r.message.slice(0, 120) };
      else {
        const j = await r.json().catch(() => ({}));
        out.brevo = r.ok ? { status: r.status, plan: Array.isArray(j.plan) ? j.plan.map((p: { type?: string }) => p.type) : undefined } : { status: r.status, code: j.code, message: String(j.message ?? "").slice(0, 200) };
      }
    }
  }
  return Response.json(out);
}
