"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Label, TextField } from "@heroui/react";

export function AdminLogin() {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await fetch("/api/admin/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: pw }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) router.refresh();
    else setErr(j.error ?? "Could not sign in");
  }
  return (
    <div className="flex min-h-dvh items-center justify-center bg-page p-4">
      <form onSubmit={submit} className="flex w-full max-w-[380px] flex-col gap-4 rounded-[18px] bg-white p-7 shadow-card">
        <h1 className="m-0 text-[22px] font-extrabold tracking-tight">Admin</h1>
        <TextField type="password" value={pw} onChange={setPw} isRequired>
          <Label>Password</Label>
          <Input autoComplete="current-password" />
        </TextField>
        {err && <p role="alert" className="m-0 text-[13px] text-rose-ink">{err}</p>}
        <Button type="submit" fullWidth isPending={busy}>Sign in</Button>
      </form>
    </div>
  );
}
