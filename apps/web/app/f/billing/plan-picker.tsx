"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@heroui/react";

export function PlanPicker({ productId, subscription, analyzeEvery }: { productId: string; subscription: "free" | "continuous"; analyzeEvery: number }) {
  const router = useRouter();
  const [every, setEvery] = useState(analyzeEvery);
  const [busy, setBusy] = useState(false);
  const save = async (sub: "free" | "continuous", n = every) => {
    setBusy(true);
    await fetch(`/api/f/products/${productId}/plan`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ subscription: sub, analyze_every: n }) });
    setBusy(false);
    router.refresh();
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      {subscription === "continuous" && (
        <label className="flex items-center gap-1.5 text-[13px] text-ink-2">Analyse every
          <input type="number" min={1} max={100} value={every} onChange={(e) => setEvery(Math.max(1, Math.min(100, Number(e.target.value) || 1)))} onBlur={() => every !== analyzeEvery && save("continuous", every)} className="num w-14 rounded-lg border border-line px-2 py-1" />
          sessions
        </label>
      )}
      <div role="group" aria-label="Plan" className="flex rounded-xl border border-line bg-subtle p-1">
        <Button size="sm" variant={subscription === "free" ? "primary" : "ghost"} isDisabled={busy} onPress={() => subscription !== "free" && save("free")}>Free</Button>
        <Button size="sm" variant={subscription === "continuous" ? "primary" : "ghost"} isDisabled={busy} onPress={() => subscription !== "continuous" && save("continuous")}>Continuous · €49/mo</Button>
      </div>
    </div>
  );
}
