import { requirePageUser } from "@/lib/auth";
import { one } from "@/lib/db";
import { decryptJson } from "@/lib/crypto";
import { TesterShell } from "@/components/tester-shell";
import type { PayoutDetails } from "@/lib/tester-options";
import { OnboardForm, type ProfileValues } from "./onboard-form";

export const metadata = { title: "Your profile" };
export const dynamic = "force-dynamic";

export default async function OnboardPage() {
  const user = await requirePageUser("tester", "/t/start");
  const p = await one<{
    skills: string[]; interests: string[]; devices: string[]; languages: string[]; country: string; city: string;
    hours_per_week: number; bio: string; payout_enc: string | null; payout_pref: { cash: string; perk: string }; onboarded_at: string | null; phone_verified: boolean;
  }>(
    `SELECT tp.skills, tp.interests, tp.devices, tp.languages, tp.country, tp.city, tp.hours_per_week, tp.bio, tp.payout_enc,
            tp.payout_pref, tp.onboarded_at, u.phone_verified
     FROM users u LEFT JOIN tester_profiles tp ON tp.user_id = u.id WHERE u.id = $1`,
    [user.id],
  );
  // Decrypted only for the tester themselves, to fill their own form.
  const payout = decryptJson<PayoutDetails>(p?.payout_enc) ?? {};
  const initial: ProfileValues = {
    name: user.name,
    skills: p?.skills ?? [],
    interests: p?.interests ?? [],
    devices: p?.devices ?? [],
    languages: p?.languages?.length ? p.languages : ["en"],
    country: p?.country ?? "",
    city: p?.city ?? "",
    hours_per_week: p?.hours_per_week ?? 2,
    bio: p?.bio ?? "",
    payout: {
      paypal: payout.paypal ?? "",
      revolut: payout.revolut ?? "",
      iban: payout.iban ?? "",
      perk_email: payout.perk_email ?? user.email,
      shipping: { name: "", line1: "", line2: "", postcode: "", city: "", country: "", ...(payout.shipping ?? {}) },
    },
    payout_pref: { cash: p?.payout_pref?.cash ?? "paypal", perk: p?.payout_pref?.perk ?? "email" },
  };
  return (
    <TesterShell user={user}>
      <OnboardForm initial={initial} isNew={!p?.onboarded_at} phoneVerified={!!p?.phone_verified} />
    </TesterShell>
  );
}
