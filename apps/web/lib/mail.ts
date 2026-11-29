import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { env } from "./env";

// Login emails over any SMTP provider (Brevo, Gmail app password, Resend SMTP…). SMTP_URL = smtps://user:pass@host:465
let transport: Transporter | null = null;

export async function sendLoginEmail(to: string, link: string, role: "founder" | "tester") {
  transport ??= nodemailer.createTransport(env.smtpUrl);
  const who = role === "founder" ? "founder" : "tester";
  await transport.sendMail({
    from: env.mailFrom || "Alpha <no-reply@alpha.local>",
    to,
    subject: "Your Alpha sign-in link",
    text: `Sign in to Alpha as a ${who}:\n\n${link}\n\nThe link works once and expires in 15 minutes. If you didn't ask for it, ignore this email.`,
    html: `<div style="font-family:system-ui,sans-serif;font-size:15px;color:#18181b">
      <p>Sign in to <b>Alpha</b> as a ${who}:</p>
      <p><a href="${link}" style="display:inline-block;background:#18181b;color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:600">Sign in</a></p>
      <p style="color:#71717a;font-size:13px">The link works once and expires in 15 minutes. If you didn't ask for it, ignore this email.</p></div>`,
  });
}
