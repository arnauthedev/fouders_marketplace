"use client";
import { useState } from "react";
import { Button, Input, Label, TextField, Tabs } from "@heroui/react";
import { useRouter } from "next/navigation";

export function LoginForm({ role: initialRole, next }: { role: "founder" | "tester"; next: string }) {
  const [role, setRole] = useState(initialRole);
  const [email, setEmail] = useState("");
  const [state, setState] = useState<{ status: "idle" | "sending" | "sent" | "error"; link?: string; error?: string }>({ status: "idle" });
  const router = useRouter();

  async function send(addr: string, as: "founder" | "tester", go = false) {
    setState({ status: "sending" });
    const r = await fetch("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: addr, role: as, next: next || undefined }), signal: AbortSignal.timeout(45_000) })
      .catch(() => null);
    if (!r) return setState({ status: "error", error: "The server didn't answer. If the site was asleep, wait a moment and try again." });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return setState({ status: "error", error: j.error ?? "Could not send the link" });
    if (go && j.devLink) { window.location.href = j.devLink; return; }
    setState({ status: "sent", link: j.devLink });
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    await send(email, role);
  }

  return (
    <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
      <Tabs selectedKey={role} onSelectionChange={(k) => { setRole(k as "founder" | "tester"); router.replace(`/login?role=${k}${next ? `&next=${encodeURIComponent(next)}` : ""}`); }}>
        <Tabs.ListContainer>
          <Tabs.List aria-label="I am a">
            <Tabs.Tab id="tester">Tester<Tabs.Indicator /></Tabs.Tab>
            <Tabs.Tab id="founder">Founder<Tabs.Indicator /></Tabs.Tab>
          </Tabs.List>
        </Tabs.ListContainer>
      </Tabs>
      <TextField isRequired type="email" name="email" value={email} onChange={setEmail}>
        <Label>Email</Label>
        <Input placeholder="you@example.com" autoComplete="email" />
      </TextField>
      <Button type="submit" fullWidth isPending={state.status === "sending"}>Send me a sign-in link</Button>
      {state.status === "error" && <p role="alert" className="m-0 text-[13px] text-rose-ink">{state.error}</p>}
      {state.status === "sent" && (
        <div className="rounded-xl bg-cobalt-tint p-3 text-[13px] text-ink">
          {state.link ? (
            <>
              <div className="font-semibold">No email needed here, so here is your link:</div>
              <a className="link mt-1 block break-all font-semibold" href={state.link}>Sign in as {email}</a>
            </>
          ) : (
            <>Check your inbox for a link from Alpha. It works once, for 15 minutes.</>
          )}
        </div>
      )}
      <div className="mt-2 rounded-xl border border-line p-3">
        <div className="mb-2 text-[12.5px] font-semibold text-mute">Just looking? Try a demo account (sample data)</div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" isDisabled={state.status === "sending"} onPress={() => send("maya@sample.alpha-demo.dev", "founder", true)}>Founder demo (Maya)</Button>
          <Button size="sm" variant="outline" isDisabled={state.status === "sending"} onPress={() => send("sam@sample.alpha-demo.dev", "tester", true)}>Tester demo (Sam)</Button>
        </div>
      </div>
    </form>
  );
}
