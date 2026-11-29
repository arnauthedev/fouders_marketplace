"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@heroui/react";

async function post(url: string, data: unknown = {}) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? "Something went wrong");
  return j;
}

export function RunAnalysis({ productId, running }: { productId: string; running: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(running ? "An analysis is running…" : null);
  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        size="sm"
        isPending={busy}
        isDisabled={running}
        onPress={async () => {
          setBusy(true);
          setMsg("Gemini is reading sessions, funnels, A/B results and code…");
          try {
            const r = await post("/api/f/improve/analyze", { productId });
            setMsg(`Done: ${r.created} new, ${r.updated} updated.`);
            router.refresh();
          } catch (e) {
            setMsg((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        Run analysis now
      </Button>
      {msg && <span role="status" className="max-w-[320px] text-right text-[12px] text-ink-2">{msg}</span>}
    </div>
  );
}

export function DraftActions({ issueId, stage, hasDiff, hasRepo, githubConnected, diff }: { issueId: string; stage: string; hasDiff: boolean; hasRepo: boolean; githubConnected: boolean; diff: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function act(kind: string, fn: () => Promise<void>) {
    setBusy(kind);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {stage !== "verified" && (
          <Button
            size="sm"
            variant={hasDiff ? "secondary" : "primary"}
            isPending={busy === "draft"}
            onPress={() =>
              act("draft", async () => {
                setMsg(hasRepo ? "Reading the relevant files (read-only) and drafting a fix…" : "Drafting a high-level plan…");
                const r = await post(`/api/f/improve/issues/${issueId}/draft`);
                setMsg(r.files?.length ? `Draft ready: ${r.files.join(", ")}${r.skipped ? ` (${r.skipped} edit${r.skipped > 1 ? "s" : ""} could not be placed)` : ""}.` : "Plan updated. No safe code edit found; the plan stays high level.");
                router.refresh();
              })
            }
          >
            {hasDiff ? "Redraft fix" : "Draft fix"}
          </Button>
        )}
        {hasDiff && (
          <Button size="sm" variant="secondary" onPress={() => { navigator.clipboard?.writeText(diff); setMsg("Diff copied. Apply it with git apply, review, and merge yourself."); }}>
            Copy diff
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          isDisabled={!githubConnected}
          isPending={busy === "pr"}
          onPress={() => act("pr", async () => { await post(`/api/f/improve/issues/${issueId}/pr`); router.refresh(); })}
        >
          Open draft PR
        </Button>
        {stage !== "verified" && stage !== "retesting" && (
          <Button
            size="sm"
            variant="outline"
            isPending={busy === "retest"}
            onPress={() =>
              act("retest", async () => {
                const r = await post(`/api/f/improve/issues/${issueId}/stage`, { stage: "retesting" });
                if (r.next) router.push(r.next);
              })
            }
          >
            Re-test after merge
          </Button>
        )}
        {stage !== "verified" && (
          <Button size="sm" variant="ghost" isPending={busy === "verify"} onPress={() => act("verify", async () => { await post(`/api/f/improve/issues/${issueId}/stage`, { stage: "verified" }); router.refresh(); })}>
            Mark verified
          </Button>
        )}
        {stage === "verified" && (
          <Button size="sm" variant="ghost" isPending={busy === "reopen"} onPress={() => act("reopen", async () => { await post(`/api/f/improve/issues/${issueId}/stage`, { stage: "found" }); router.refresh(); })}>
            Reopen
          </Button>
        )}
      </div>
      {!githubConnected && <p className="m-0 text-[12px] text-mute">Draft PRs need read-only GitHub access, which isn’t connected yet. Copy the diff and open the PR yourself.</p>}
      {msg && <p role="status" className="m-0 text-[12.5px] text-ink-2">{msg}</p>}
    </div>
  );
}
