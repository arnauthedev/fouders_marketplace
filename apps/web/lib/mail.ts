import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { env } from "./env";

// Login emails. Brevo's HTTPS API when BREVO_API_KEY is set (works on Render's free plan, which blocks SMTP ports
// 25/465/587); otherwise any SMTP provider via SMTP_URL (e.g. Brevo on port 2525, or a Gmail app password locally).
let transport: Transporter | null = null;

function sender() {
  const m = env.mailFrom.match(/^\s*(.*?)\s*<\s*([^>]+)\s*>\s*$/);
  return m ? { name: m[1] || "Alpha", email: m[2] } : { name: "Alpha", email: env.mailFrom || "no-reply@alpha.local" };
}

export async function sendLoginEmail(to: string, link: string, role: "founder" | "tester") {
  const who = role === "founder" ? "founder" : "tester";
  const subject = "Your Alpha sign-in link";
  const text = `Sign in to Alpha as a ${who}:\n\n${link}\n\nThe link works once and expires in 15 minutes. If you didn't ask for it, ignore this email.`;
  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;color:#18181b">
      <p>Sign in to <b>Alpha</b> as a ${who}:</p>
      <p><a href="${link}" style="display:inline-block;background:#18181b;color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:600">Sign in</a></p>
      <p style="color:#71717a;font-size:13px">The link works once and expires in 15 minutes. If you didn't ask for it, ignore this email.</p></div>`;

  if (env.brevoApiKey) {
    const r = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": env.brevoApiKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ sender: sender(), to: [{ email: to }], subject, textContent: text, htmlContent: html }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok) throw new Error(`Brevo API HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return;
  }
  if (!transport) {
    // Timeouts so a blocked port fails in seconds instead of hanging the request.
    const u = new URL(env.smtpUrl);
    transport = nodemailer.createTransport({
      host: u.hostname, port: Number(u.port || (u.protocol === "smtps:" ? 465 : 587)), secure: u.protocol === "smtps:",
      auth: { user: decodeURIComponent(u.username), pass: decodeURIComponent(u.password) },
      connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000,
    });
  }
  const s = sender();
  await transport.sendMail({ from: `${s.name} <${s.email}>`, to, subject, text, html });
}
