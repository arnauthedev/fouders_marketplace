"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@heroui/react";

export function RewardActions(p: { payoutId: string; canChoose: boolean; method: "cash" | "perk"; perk: string; amount: string; founder: string; remindedAt: string | null }) {
  const [method, setMethod] = useState(p.method);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const router = useRouter();
  const recentlyReminded = p.remindedAt && Date.now() - new Date(p.remindedAt).getTime() < 86_400_000;

  async function choose(m: "cash" | "perk") {
    const prev = method;
    setMethod(m);
    const r = await fetch(`/api/tester/payouts/${p.payoutId}/method`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ method: m }) });
    if (!r.ok) {
      setMethod(prev);
      setMsg((await r.json().catch(() => ({}))).error ?? "Could not change it");
    }
  }
  async function remind() {
    setPending(true);
    const r = await fetch(`/api/payouts/${p.payoutId}/remind`, { method: "POST" });
    const j = await r.json().catch(() => ({}));
    setPending(false);
    setMsg(r.ok ? `We reminded ${p.founder}.` : (j.error ?? "Could not send the reminder"));
    if (r.ok) router.refresh();
  }

  return (
    <div className="flex flex-col gap-2">
      {p.canChoose && (
        <div role="group" aria-label="Redeem as" className="flex flex-wrap gap-2">
          {(["cash", "perk"] as const).map((m) => (
            <button key={m} type="button" aria-pressed={method === m} onClick={() => choose(m)} className={`min-h-9 rounded-full border px-3.5 text-[13px] font-semibold ${method === m ? "border-ink bg-ink text-white" : "border-line bg-white"}`}>
              {m === "cash" ? `Cash · ${p.amount}` : p.perk}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex-1 text-[12.5px] text-ink-2">
          Waiting for {p.founder} to send {method === "cash" ? p.amount : p.perk}. Founders usually pay within 24 h.
        </span>
        <Button size="sm" variant="secondary" isDisabled={!!recentlyReminded} isPending={pending} onPress={remind}>
          {recentlyReminded ? "Reminded" : "Remind founder"}
        </Button>
      </div>
      {msg && <div role="status" className="text-[12.5px] text-mute">{msg}</div>}
    </div>
  );
}
