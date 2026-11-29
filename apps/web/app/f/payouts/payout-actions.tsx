"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@heroui/react";

const LABEL: Record<string, string> = { paypal: "PayPal", revolut: "Revolut", iban: "IBAN", email: "Code by email", shipping: "Ship to address" };
type Details = { paypal?: string; revolut?: string; iban?: string; perk_email?: string; shipping?: Record<string, string> };

function lines(d: Details, method: string, pref: string | null, contact: string): { k: string; v: string }[] {
  const out: { k: string; v: string }[] = [];
  const add = (k: string, v?: string) => v && out.push({ k, v });
  if (method === "cash") {
    const order = [pref, "paypal", "revolut", "iban"].filter((x, i, a) => x && a.indexOf(x) === i) as string[];
    for (const m of order) add(LABEL[m] ?? m, (d as Record<string, string | undefined>)[m]);
  } else {
    if (pref === "shipping" && d.shipping) add("Ship to", Object.values(d.shipping).filter(Boolean).join(", "));
    add("Code by email", d.perk_email || contact);
    if (pref !== "shipping" && d.shipping) add("Ship to", Object.values(d.shipping).filter(Boolean).join(", "));
  }
  if (!out.length) add("Contact", contact);
  return out;
}

/** Reveals the tester's payout details on demand (D26). Fetched only when asked, never cached. */
export function PayTo({ payoutId, method, pref }: { payoutId: string; method: string; pref: string | null }) {
  const [data, setData] = useState<{ k: string; v: string }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (data) return (
    <div className="flex flex-col gap-0.5 text-[12.5px]">
      {data.map((l) => <div key={l.k}><span className="text-mute">{l.k}:</span> <span className="select-all font-mono">{l.v}</span></div>)}
      <button type="button" className="self-start text-[11.5px] text-mute hover:text-ink" onClick={() => setData(null)}>Hide</button>
    </div>
  );
  return (
    <div className="flex flex-col items-start gap-0.5">
      <Button size="sm" variant="ghost" isPending={busy} onPress={async () => {
        setBusy(true); setErr("");
        const r = await fetch(`/api/f/payouts/${payoutId}/details`, { cache: "no-store" });
        const j = await r.json().catch(() => ({}));
        setBusy(false);
        if (!r.ok) return setErr(j.error ?? "Not available");
        setData(lines(j.details ?? {}, method, j.preferred ?? pref, j.contact_email));
      }}>{pref ? `${LABEL[pref] ?? pref} · show` : "Show details"}</Button>
      {err && <span className="text-[11.5px] text-mute">{err}</span>}
    </div>
  );
}

export function MarkPaid({ payoutId, paid }: { payoutId: string; paid: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button size="sm" variant={paid ? "outline" : "primary"} isPending={busy} className={paid ? "border-green/40 bg-green-tint text-green-ink" : ""}
      aria-label={paid ? "Paid. Press to mark as not paid" : "Mark as paid"}
      onPress={async () => {
        if (paid && !confirm("Mark this payout as not paid again?")) return;
        setBusy(true);
        await fetch(`/api/f/payouts/${payoutId}/paid`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ paid: !paid }) });
        setBusy(false);
        router.refresh();
      }}>{paid ? "Paid ✓" : "Mark paid"}</Button>
  );
}
