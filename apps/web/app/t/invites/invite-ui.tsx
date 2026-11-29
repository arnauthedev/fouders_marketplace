"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Label, TextField } from "@heroui/react";
import { crEur } from "@/lib/credits";

async function post(url: string, data?: unknown): Promise<{ ok: boolean; j: { error?: string; next?: string } }> {
  try {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data ?? {}) });
    return { ok: r.ok, j: await r.json().catch(() => ({})) };
  } catch {
    return { ok: false, j: { error: "No connection. Please try again." } };
  }
}
const daysLeft = (d: string | null) => {
  if (!d) return "";
  const h = Math.round((new Date(d).getTime() - Date.now()) / 3_600_000);
  return h <= 0 ? "closing now" : h < 24 ? `${h} h left` : `${Math.ceil(h / 24)} days left`;
};

export function InviteCard({ id, product, founder, what, why, minutes, credits, deadline }: { id: string; product: string; founder: string; what: string; why: string; minutes: number; credits: number; deadline: string | null }) {
  const router = useRouter();
  const [mode, setMode] = useState<"view" | "brief" | "decline">("view");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function accept() {
    setBusy(true); setErr("");
    const r = await post(`/api/tester/invites/${id}/accept`);
    if (r.ok && r.j.next) return router.push(r.j.next);
    setErr(r.j.error ?? "Could not accept"); setBusy(false);
  }
  async function decline() {
    setBusy(true); setErr("");
    const r = await post(`/api/tester/invites/${id}/decline`, { reason });
    if (r.ok) return router.refresh();
    setErr(r.j.error ?? "Could not decline"); setBusy(false);
  }
  return (
    <article className="flex flex-col gap-3 rounded-[18px] bg-white p-5 shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><h3 className="m-0 text-[18px] font-extrabold">{product}</h3><div className="text-[13px] text-mute">From {founder}</div></div>
        <span className="rounded-full bg-amber-tint px-3 py-1 text-[12.5px] font-semibold text-amber-ink">{daysLeft(deadline)}</span>
      </div>
      {what && <p className="m-0 text-[14px] text-ink-2">{what}</p>}
      <div className="rounded-xl bg-cobalt-tint p-3 text-[13.5px]"><b>Why you were picked:</b> {why || "Your profile fits what this founder is looking for."}</div>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-[14px]"><span><b className="num">{minutes}</b> minutes</span><span>Reward <b className="num">{crEur(credits)}</b>, paid by the founder</span></div>

      {mode === "view" && (
        <div className="flex gap-2"><Button fullWidth onPress={() => setMode("brief")}>Accept</Button><Button variant="secondary" onPress={() => setMode("decline")}>Decline</Button></div>
      )}
      {mode === "brief" && (
        <div className="flex flex-col gap-3 rounded-xl bg-subtle p-4 text-[13.5px]">
          <b className="text-[14px]">Quick briefing</b>
          <ul className="m-0 flex list-disc flex-col gap-1 pl-5">
            <li>You'll open the product and work through 3 short steps while your screen and voice are recorded.</li>
            <li>A timer runs while you test. Afterwards you write or speak your feedback.</li>
            <li>Keep what you see confidential. The founder sees your recording, answers and profile summary for this test only.</li>
            <li>You already agreed to recording, confidentiality, data sharing and how rewards work during onboarding. Accepting confirms that for this test.</li>
          </ul>
          <div className="flex gap-2"><Button fullWidth isPending={busy} onPress={accept}>Confirm and start</Button><Button variant="secondary" onPress={() => setMode("view")}>Back</Button></div>
        </div>
      )}
      {mode === "decline" && (
        <div className="flex flex-col gap-3 rounded-xl bg-subtle p-4">
          <TextField value={reason} onChange={setReason}><Label>Reason (optional)</Label><Input maxLength={300} placeholder="Not enough time this week" /></TextField>
          <div className="flex gap-2"><Button variant="danger" isPending={busy} onPress={decline}>Decline invitation</Button><Button variant="secondary" onPress={() => setMode("view")}>Back</Button></div>
        </div>
      )}
      {err && <p role="alert" className="m-0 text-[13px] text-rose-ink">{err}</p>}
    </article>
  );
}

export function PauseToggle({ paused }: { paused: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(paused);
  const [busy, setBusy] = useState(false);
  async function flip() {
    setBusy(true);
    const r = await post("/api/tester/availability", { paused: !on });
    setBusy(false);
    if (r.ok) { setOn(!on); router.refresh(); }
  }
  return <Button variant="secondary" isPending={busy} onPress={flip}>{on ? "Resume invites" : "Pause invites"}</Button>;
}

export function PilotCard({ id, founder, product }: { id: string; founder: string; product: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  async function answer(accept: boolean) {
    setBusy(accept ? "y" : "n");
    const r = await post(`/api/tester/pilot/${id}`, { accept });
    if (r.ok) router.refresh(); else setBusy("");
  }
  return (
    <article className="flex flex-col gap-2 rounded-[18px] bg-green-tint p-5">
      <h3 className="m-0 text-[16px] font-extrabold">{founder} would like to talk</h3>
      <p className="m-0 text-[14px]">They liked your feedback on {product} and would like you to join a design pilot: a longer, closer collaboration. Saying yes just lets them contact you; there's no commitment.</p>
      <div className="flex gap-2"><Button isPending={busy === "y"} onPress={() => answer(true)}>Yes, I'm interested</Button><Button variant="secondary" isPending={busy === "n"} onPress={() => answer(false)}>No thanks</Button></div>
    </article>
  );
}
