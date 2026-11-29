"use client";
import { useState } from "react";
import { Button, Input, Label, TextField, Tabs } from "@heroui/react";
import { useRouter } from "next/navigation";

export function LoginForm({ role: initialRole, next, lockRole = false, defaultEmail = "", cta = "Send me a sign-in link" }: { role: "founder" | "tester"; next: string; lockRole?: boolean; defaultEmail?: string; cta?: string }) {
  const [role, setRole] = useState(initialRole);
  const [email, setEmail] = useState(defaultEmail);
  const [state, setState] = useState<{ status: "idle" | "sending" | "sent" | "error"; link?: string; error?: string }>({ status: "idle" });
  const router = useRouter();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState({ status: "sending" });
    const r = await fetch("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, role, next: next || undefined }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return setState({ status: "error", error: j.error ?? "Could not send the link" });
    setState({ status: "sent", link: j.devLink });
  }

  return (
    <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
      {!lockRole && <Tabs selectedKey={role} onSelectionChange={(k) => { setRole(k as "founder" | "tester"); router.replace(`/login?role=${k}${next ? `&next=${encodeURIComponent(next)}` : ""}`); }}>
        <Tabs.ListContainer>
          <Tabs.List aria-label="I am a">
            <Tabs.Tab id="tester">Tester<Tabs.Indicator /></Tabs.Tab>
            <Tabs.Tab id="founder">Founder<Tabs.Indicator /></Tabs.Tab>
          </Tabs.List>
        </Tabs.ListContainer>
      </Tabs>}
      <TextField isRequired type="email" name="email" value={email} onChange={setEmail}>
        <Label>Email</Label>
        <Input placeholder="you@example.com" autoComplete="email" />
      </TextField>
      <Button type="submit" fullWidth isPending={state.status === "sending"}>{cta}</Button>
      {state.status === "error" && <p role="alert" className="m-0 text-[13px] text-rose-ink">{state.error}</p>}
      {state.status === "sent" && (
        <div className="rounded-xl bg-cobalt-tint p-3 text-[13px] text-ink">
          {state.link ? (
            <>
              <div className="font-semibold">No mail provider is set up on this machine yet, so here is your link:</div>
              <a className="link mt-1 block break-all font-semibold" href={state.link}>Sign in as {email}</a>
            </>
          ) : (
            <>Check your inbox for a link from Alpha. It works once, for 15 minutes.</>
          )}
        </div>
      )}
    </form>
  );
}
