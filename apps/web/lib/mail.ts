import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { env } from "./env";

// Transactional mail to people already in the pool (invites, nudges, pilot offers). Without SMTP_URL nothing is sent and
// the in-app inbox (/t/invites) is the channel; callers get `false` so they can say so honestly.
let transport: Transporter | null = null;
export async function sendTesterMail(to: string, subject: string, text: string): Promise<boolean> {
  if (!env.smtpUrl) {
    console.log(`[mail] not sent (no SMTP_URL): "${subject}"`);
    return false;
  }
  try {
    transport ??= nodemailer.createTransport(env.smtpUrl);
    await transport.sendMail({ from: env.mailFrom, to, subject: subject.replace(/[\r\n]+/g, " ").slice(0, 150), text });
    return true;
  } catch (e) {
    console.error("[mail] send failed:", e instanceof Error ? e.message : e);
    return false;
  }
}
