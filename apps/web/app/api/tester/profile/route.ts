import { z } from "zod";
import { route, apiUser, body, json } from "@/lib/http";
import { q } from "@/lib/db";
import { encryptJson, decryptJson } from "@/lib/crypto";
import { SKILLS, INTERESTS, DEVICES, LANGUAGES, COUNTRIES, CASH_METHODS, PERK_METHODS, type PayoutDetails } from "@/lib/tester-options";

const oneOf = (list: string[]) => z.string().refine((v) => list.includes(v), "Unknown option");
const short = (max: number) => z.string().trim().max(max);

// IBAN: 15–34 alphanumerics after removing spaces. Card numbers (13–19 digits only) are refused (D26).
const iban = z
  .string()
  .trim()
  .transform((v) => v.replace(/\s+/g, "").toUpperCase())
  .refine((v) => v === "" || /^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(v), "That does not look like an IBAN");
const handle = short(80).refine((v) => !/\b\d{13,19}\b/.test(v.replace(/[\s-]/g, "")), "Never enter card numbers");

const Body = z.object({
  name: short(60).min(1),
  skills: z.array(oneOf(SKILLS)).max(12),
  interests: z.array(oneOf(INTERESTS)).max(13),
  devices: z.array(oneOf(DEVICES.map((d) => d.id))).max(6),
  languages: z.array(oneOf(LANGUAGES.map((l) => l.id))).max(9),
  country: z.union([z.literal(""), oneOf(COUNTRIES.map((c) => c.id))]),
  city: short(60),
  hours_per_week: z.number().int().min(0).max(40),
  bio: short(400),
  payout: z
    .object({
      paypal: handle.optional(),
      revolut: handle.optional(),
      iban: iban.optional(),
      perk_email: z.union([z.literal(""), z.string().trim().toLowerCase().email().max(200)]).optional(),
      shipping: z
        .object({ name: short(80), line1: short(120), line2: short(120), postcode: short(20), city: short(60), country: short(60) })
        .partial()
        .optional(),
    })
    .optional(),
  payout_pref: z.object({ cash: oneOf(CASH_METHODS.map((m) => m.id)), perk: oneOf(PERK_METHODS.map((m) => m.id)) }),
});

export const POST = route(async (req) => {
  const user = await apiUser(req, "tester");
  const b = await body(req, Body, 16_000);
  // Keep stored payout fields the form left untouched; drop empty strings.
  const prevRow = await q<{ payout_enc: string | null }>("SELECT payout_enc FROM tester_profiles WHERE user_id = $1", [user.id]);
  const prev = decryptJson<PayoutDetails>(prevRow[0]?.payout_enc) ?? {};
  const next: PayoutDetails = { ...prev, ...(b.payout ?? {}) };
  for (const k of ["paypal", "revolut", "iban", "perk_email"] as const) if (!next[k]) delete next[k];
  const payoutEnc = Object.keys(next).length ? encryptJson(next) : null;

  await q("UPDATE users SET name = $2 WHERE id = $1", [user.id, b.name]);
  await q(
    `INSERT INTO tester_profiles (user_id, skills, interests, devices, languages, country, city, hours_per_week, bio, payout_enc, payout_pref, onboarded_at, embedding, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now(), NULL, now())
     ON CONFLICT (user_id) DO UPDATE SET skills = EXCLUDED.skills, interests = EXCLUDED.interests, devices = EXCLUDED.devices,
       languages = EXCLUDED.languages, country = EXCLUDED.country, city = EXCLUDED.city, hours_per_week = EXCLUDED.hours_per_week,
       bio = EXCLUDED.bio, payout_enc = EXCLUDED.payout_enc, payout_pref = EXCLUDED.payout_pref,
       onboarded_at = COALESCE(tester_profiles.onboarded_at, now()), embedding = NULL, updated_at = now()`,
    [user.id, b.skills, b.interests, b.devices, b.languages, b.country, b.city, b.hours_per_week, b.bio, payoutEnc, JSON.stringify(b.payout_pref)],
  );
  return json({ ok: true });
});
