"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@heroui/react";
import { VoiceInput } from "@/components/voice-input";

export function NewBrief() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function go() {
    setBusy(true); setErr("");
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
      const r = await fetch("/api/f/briefs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, timezone: tz }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setErr(j.issues?.[0]?.message ?? j.error ?? "Something went wrong. Your text is still here, try again.");
        setBusy(false);
        return;
      }
      router.push(`/f/briefs/${j.id}`);
    } catch {
      setErr("No connection. Your text is still here, try again.");
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-[680px] flex-col gap-5 p-5">
      <div>
        <h2 className="m-0 text-[22px] font-extrabold tracking-tight">Describe your product and who should test it</h2>
        <p className="m-0 mt-1 text-[14px] text-mute">Say it like you'd tell a friend: what you built, who should try it, what you want to learn, your budget and when you need results. We turn it into a brief you can edit.</p>
      </div>
      <VoiceInput value={text} onChange={setText} label="What you said (edit freely)" placeholder="I'm building PayHop, a cross-border payments app for freelancers. I need freelance designers who invoice clients abroad. I want to learn where sending a payment gets confusing. Budget is €200 and I need results within 5 days." />
      {err && <p role="alert" className="m-0 text-[13px] text-rose-ink">{err}</p>}
      <Button size="lg" isPending={busy} isDisabled={text.trim().length < 15} onPress={go}>Build my brief</Button>
    </div>
  );
}
