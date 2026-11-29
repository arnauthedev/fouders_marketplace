"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Label, TextArea, TextField } from "@heroui/react";

const post = (url: string, data: unknown) =>
  fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) }).then(async (r) => ({ ok: r.ok, data: await r.json().catch(() => ({})) }));

type RuleRow = { key: string; label: string; hint: string; v: number; why: string };

/** Founder can move the AI insight score by at most ±2 points, with a reason the tester sees (D11). */
export function ScoreAdjust({ feedbackId, aiScore, adjustment, reason, rubric, locked, testerName }: { feedbackId: string; aiScore: number; adjustment: number; reason: string; rubric: RuleRow[]; locked: boolean; testerName: string }) {
  const router = useRouter();
  const [adj, setAdj] = useState(adjustment);
  const [why, setWhy] = useState(reason);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const score = Math.max(0, Math.min(10, aiScore + adj));
  const dirty = adj !== adjustment || why !== reason;
  const first = testerName.split(" ")[0] || "The tester";
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="text-[12.5px] text-mute">AI score {aiScore.toFixed(1)}{adj ? ` · you ${adj > 0 ? "+" : ""}${adj}` : ""}</span>
        <div className="flex items-center gap-1.5">
          <Button isIconOnly size="sm" variant="outline" aria-label="Lower score" isDisabled={locked || adj <= -2} onPress={() => setAdj((a) => Math.max(-2, a - 0.5))}>−</Button>
          <span className="num w-12 text-center text-[22px] font-extrabold text-cobalt">{score.toFixed(1)}</span>
          <Button isIconOnly size="sm" variant="outline" aria-label="Raise score" isDisabled={locked || adj >= 2} onPress={() => setAdj((a) => Math.min(2, a + 0.5))}>+</Button>
        </div>
      </div>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {rubric.map((r) => (
          <li key={r.key} title={r.why || r.hint}>
            <div className="grid grid-cols-[96px_1fr_32px] items-center gap-2 text-[13px]">
              <span>{r.label}</span>
              <div className="h-2 overflow-hidden rounded-full bg-page"><div className="h-full rounded-full bg-cobalt" style={{ width: `${(r.v / 2.5) * 100}%` }} /></div>
              <span className="num text-right font-semibold">{r.v.toFixed(1)}</span>
            </div>
            {r.why && <div className="pl-[104px] text-[11.5px] leading-snug text-mute">{r.why}</div>}
          </li>
        ))}
      </ul>
      {adj !== 0 && !locked && (
        <TextField value={why} onChange={setWhy} isRequired>
          <Label>Why? {first} sees this</Label>
          <TextArea rows={2} placeholder="e.g. The repro steps didn't work for me on Chrome." />
        </TextField>
      )}
      <p className="m-0 text-[12px] text-mute">
        {locked ? "Already paid, so the score is final." : adj === 0 ? `AI score from four public rules. Adjust if it got something wrong; ${first} sees your reason.` : `Adjusted by you. ${first} will see the change and your reason before payout.`}
      </p>
      {dirty && !locked && (
        <Button size="sm" isPending={busy} isDisabled={adj !== 0 && why.trim().length < 5} onPress={async () => {
          setBusy(true); setMsg("");
          const r = await post(`/api/f/feedback/${feedbackId}/adjust`, { adjustment: adj, reason: why });
          setBusy(false);
          if (!r.ok) setMsg(r.data.error ?? "Failed"); else { setMsg("Saved"); router.refresh(); }
        }}>Save score</Button>
      )}
      {msg && <span role="status" className={`text-[12px] ${msg === "Saved" ? "text-green-ink" : "text-rose-ink"}`}>{msg}</span>}
    </div>
  );
}

export function ReviewCredits({ sessionId, review, note, paid }: { sessionId: string; review: string; note: string; paid: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<"view" | "dispute">("view");
  const [text, setText] = useState(note);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const send = async (r: "approved" | "disputed" | "none") => {
    setBusy(true); setErr("");
    const res = await post(`/api/f/sessions/${sessionId}/review`, { review: r, note: r === "disputed" ? text : "" });
    setBusy(false);
    if (!res.ok) setErr(res.data.error ?? "Failed"); else { setMode("view"); router.refresh(); }
  };
  if (paid) return <p className="mb-0 mt-3 text-[12.5px] text-green-ink">Marked as paid.</p>;
  return (
    <div className="mt-3 flex flex-col gap-2">
      {review === "approved" && <p className="m-0 text-[12.5px] font-semibold text-green-ink">You approved these credits.</p>}
      {review === "disputed" && <p className="m-0 text-[12.5px] text-rose-ink"><span className="font-semibold">Disputed:</span> {note}</p>}
      {mode === "dispute" ? (
        <>
          <TextField value={text} onChange={setText} isRequired><Label>What's wrong? The tester sees this</Label><TextArea rows={2} /></TextField>
          <div className="flex gap-2"><Button size="sm" variant="danger-soft" isPending={busy} isDisabled={text.trim().length < 5} onPress={() => send("disputed")}>Send dispute</Button><Button size="sm" variant="ghost" onPress={() => setMode("view")}>Cancel</Button></div>
        </>
      ) : (
        <div className="flex flex-wrap gap-2">
          {review !== "approved" && <Button size="sm" isPending={busy} onPress={() => send("approved")}>Approve credits</Button>}
          {review !== "disputed" && <Button size="sm" variant="outline" onPress={() => setMode("dispute")}>Dispute</Button>}
          {review !== "none" && <Button size="sm" variant="ghost" isPending={busy} onPress={() => send("none")}>Undo</Button>}
        </div>
      )}
      {err && <span role="alert" className="text-[12px] text-rose-ink">{err}</span>}
    </div>
  );
}
