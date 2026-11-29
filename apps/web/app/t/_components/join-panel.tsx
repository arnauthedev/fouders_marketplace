"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Checkbox, Tabs } from "@heroui/react";

export type JoinOption = { kind: "web" | "testflight" | "play" | "download"; url?: string; label?: string };

const LABEL: Record<JoinOption["kind"], string> = { web: "Web", testflight: "iPhone", play: "Android", download: "Download" };
function how(o: JoinOption, host: string, sdk: boolean): string[] {
  switch (o.kind) {
    case "web":
      return [
        `Start the test here, then open ${host} from the live page (the link there is personal to you).`,
        "When asked, share only the product tab or window, and your microphone.",
        sdk ? "Keep the Alpha tab open; steps tick off by themselves as you reach them." : "Keep the Alpha tab open; tick each step as you reach it and say out loud what you think.",
      ];
    case "testflight":
      return ["Install TestFlight from the App Store.", "Open the invite link below on your iPhone.", "Start screen recording from Control Center when the test begins."];
    case "play":
      return ["Join the Google Play test with the link below.", "Install the app from the Play Store page that opens.", "Alpha asks to record your screen when you start."];
    case "download":
      return ["Download the build from the link below.", "Install and open it.", "Share that window when Alpha asks to record."];
  }
}

export function JoinPanel(props: {
  testId: string;
  state: "visitor" | "founder" | "tester" | "joined" | "done";
  options: JoinOption[];
  productHost: string;
  founderName: string;
  timeText: string;
  excluded: string | null;
  continueHref: string | null;
  sdk: boolean;
}) {
  const { testId, state, options, productHost, founderName, timeText, excluded, sdk } = props;
  const [tab, setTab] = useState<string>(options[0].kind);
  const [c, setC] = useState([false, false, false]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const router = useRouter();
  const opt = options.find((o) => o.kind === tab) ?? options[0];
  const texts = [
    `Record my screen and my voice while I test. Only ${founderName} sees it, and I can delete it anytime.`,
    "Rewards depend on the steps I reach and how useful my feedback is, never on whether I like the product.",
    `I have ${timeText.replace(/^about /, "about ")} for this.`,
  ];
  const ok = c.every(Boolean);

  async function start() {
    setPending(true);
    setError(null);
    const r = await fetch(`/api/tests/${testId}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ consent: { recording: true, rewards: true, time: true }, join_option: opt.kind }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      setPending(false);
      return setError(j.error ?? "Could not start the test");
    }
    router.push(j.next);
  }

  return (
    <>
      <section aria-label="How to join" className="rounded-[18px] bg-white px-5 py-[18px] shadow-card">
        <h2 className="m-0 mb-3 text-[15px] font-bold">How to join</h2>
        {options.length > 1 && (
          <Tabs selectedKey={tab} onSelectionChange={(k) => setTab(String(k))} className="mb-3">
            <Tabs.ListContainer>
              <Tabs.List aria-label="Platform">
                {options.map((o) => (
                  <Tabs.Tab key={o.kind} id={o.kind}>{o.label || LABEL[o.kind]}<Tabs.Indicator /></Tabs.Tab>
                ))}
              </Tabs.List>
            </Tabs.ListContainer>
          </Tabs>
        )}
        <ol className="m-0 flex flex-col gap-1.5 pl-5 text-[13.5px] leading-normal text-ink-2">
          {how(opt, productHost, sdk).map((h) => <li key={h}>{h}</li>)}
        </ol>
        {opt.kind !== "web" && opt.url && (
          <div className="mt-3 flex items-center gap-2 rounded-[12px] bg-page p-2 pl-3">
            <code className="min-w-0 flex-1 truncate font-mono text-[12.5px]">{opt.url}</code>
            <Button size="sm" variant="secondary" onPress={() => { navigator.clipboard?.writeText(opt.url!); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
              {copied ? "Copied" : "Copy link"}
            </Button>
          </div>
        )}
      </section>

      <section aria-label="Consent" className="flex flex-col gap-3 rounded-[18px] bg-white px-5 py-[18px] shadow-card">
        {state === "joined" && props.continueHref ? (
          <>
            <div className="text-[13.5px] text-ink-2">You already joined this test.</div>
            <Link href={props.continueHref} className="flex h-12 items-center justify-center rounded-[12px] bg-ink text-[15px] font-bold text-white no-underline">Continue test</Link>
          </>
        ) : state === "done" ? (
          <>
            <div className="text-[13.5px] text-ink-2">You finished this test. Thanks for the insight.</div>
            <Link href="/t/rewards" className="flex h-12 items-center justify-center rounded-[12px] bg-ink text-[15px] font-bold text-white no-underline">See your rewards</Link>
          </>
        ) : state === "founder" ? (
          <div className="text-[13.5px] text-mute">You are signed in as a founder. Testers see the start button here.</div>
        ) : state === "visitor" ? (
          <>
            <div className="text-[13.5px] text-ink-2">Sign in as a tester to start. It takes a minute, no password.</div>
            <Link href={`/login?role=tester&next=${encodeURIComponent(`/t/tests/${testId}`)}`} className="flex h-12 items-center justify-center rounded-[12px] bg-ink text-[15px] font-bold text-white no-underline">Sign in to start</Link>
          </>
        ) : (
          <>
            {excluded && <div role="note" className="rounded-[12px] bg-rose-tint px-3 py-2 text-[13px] text-rose-ink">{excluded}. You can&apos;t join this one.</div>}
            {texts.map((text, i) => (
              <Checkbox key={i} isSelected={c[i]} onChange={(v) => setC((prev) => prev.map((x, j) => (j === i ? v : x)))} isDisabled={!!excluded}>
                <Checkbox.Content>
                  <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
                  <span className="text-[13.5px] leading-snug">{text}</span>
                </Checkbox.Content>
              </Checkbox>
            ))}
            <Button fullWidth size="lg" isDisabled={!ok || !!excluded} isPending={pending} onPress={start}>
              {ok ? "Start test" : "Tick all three to start"}
            </Button>
            {error && <p role="alert" className="m-0 text-[13px] text-rose-ink">{error}</p>}
          </>
        )}
      </section>
    </>
  );
}
