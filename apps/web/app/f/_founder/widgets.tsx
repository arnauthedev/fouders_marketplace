"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Spinner } from "@heroui/react";

const post = (url: string, data: unknown) =>
  fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) }).then(async (r) => ({ ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) }));

/** Re-renders the server page every N seconds so numbers stay live (HOverview). Pauses when the tab is hidden. */
export function AutoRefresh({ seconds = 10 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, seconds * 1000);
    return () => clearInterval(id);
  }, [router, seconds]);
  return null;
}

export function RunFindings({ testId, label = "Run AI analysis" }: { testId: string; label?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <div className="flex flex-col items-end gap-1">
      <Button size="sm" variant="outline" isPending={busy} onPress={async () => {
        setBusy(true); setErr("");
        const r = await post(`/api/f/tests/${testId}/findings`, {});
        setBusy(false);
        if (!r.ok) setErr(r.data.error ?? "Failed"); else router.refresh();
      }}>{busy ? <><Spinner size="sm" color="current" /> Analysing…</> : label}</Button>
      {err && <span role="alert" className="max-w-[320px] text-right text-[12px] text-rose-ink">{err}</span>}
    </div>
  );
}

export function RaiseOffer({ testId, pct, label }: { testId: string; pct: number; label: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <div className="flex flex-col items-start gap-1">
      <Button size="sm" isPending={busy} onPress={async () => {
        setBusy(true); setErr("");
        const r = await post(`/api/f/tests/${testId}/raise`, { pct });
        setBusy(false);
        if (!r.ok) setErr(r.data.error ?? "Failed"); else router.refresh();
      }}>{label}</Button>
      {err && <span role="alert" className="text-[12px] text-rose-ink">{err}</span>}
    </div>
  );
}

export function TestStatus({ testId, status }: { testId: string; status: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (status === "closed" || status === "draft") return null;
  const next = status === "live" ? "paused" : "live";
  return (
    <Button size="sm" variant="ghost" isPending={busy} onPress={async () => {
      setBusy(true); await post(`/api/f/tests/${testId}/status`, { status: next }); setBusy(false); router.refresh();
    }}>{status === "live" ? "Pause test" : "Resume test"}</Button>
  );
}

export function CopyLink({ url, label = "Copy tester link" }: { url: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button size="sm" variant="outline" onPress={async () => {
      const full = url.startsWith("http") ? url : `${window.location.origin}${url}`;
      await navigator.clipboard?.writeText(full).catch(() => {});
      setDone(true); setTimeout(() => setDone(false), 1800);
    }}>{done ? "Copied ✓" : label}</Button>
  );
}
