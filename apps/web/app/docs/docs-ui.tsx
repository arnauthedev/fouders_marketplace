"use client";
import { useState } from "react";
import { Button, Chip, Table } from "@heroui/react";

export type Param = { name: string; type: string; desc: string };

export function ParamTable({ label, rows }: { label: string; rows: Param[] }) {
  return (
    <Table className="mt-3">
      <Table.ScrollContainer>
        <Table.Content aria-label={label} className="min-w-[520px]">
          <Table.Header>
            <Table.Column isRowHeader>Name</Table.Column>
            <Table.Column>Type</Table.Column>
            <Table.Column>Description</Table.Column>
          </Table.Header>
          <Table.Body>
            {rows.map((p) => (
              <Table.Row key={p.name}>
                <Table.Cell><code className="font-mono text-[12.5px] font-semibold">{p.name}</code></Table.Cell>
                <Table.Cell><span className="font-mono text-[12px] text-mute">{p.type}</span></Table.Cell>
                <Table.Cell><span className="text-[13.5px] text-ink-2">{p.desc}</span></Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Content>
      </Table.ScrollContainer>
    </Table>
  );
}

export function CopyButton({ text, dark = false }: { text: string; dark?: boolean }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      size="sm"
      variant={dark ? "ghost" : "tertiary"}
      className={dark ? "text-white/80 hover:text-white" : ""}
      onPress={async () => {
        await navigator.clipboard.writeText(text).catch(() => {});
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? "Copied" : "Copy"}
    </Button>
  );
}

export function CodeBlock({ code }: { code: string }) {
  return (
    <div className="relative mt-3">
      <pre className="m-0 overflow-x-auto whitespace-pre rounded-xl border border-page bg-subtle px-3.5 py-3 pr-20 font-mono text-[13px] leading-relaxed text-ink">{code}</pre>
      <div className="absolute right-1.5 top-1.5"><CopyButton text={code} /></div>
    </div>
  );
}

/** Dark code panel with language pills (v4 HDocs right column). */
export function CodePanel({ samples, response }: { samples: { label: string; code: string }[]; response: { title: string; status: string; body: string } }) {
  const [i, setI] = useState(0);
  const cur = samples[i];
  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-hidden rounded-[16px] bg-ink text-white">
        <div className="flex items-center gap-1 border-b border-white/10 px-3 py-2" role="tablist" aria-label="Language">
          {samples.map((s, k) => (
            <button
              key={s.label}
              role="tab"
              aria-selected={k === i}
              onClick={() => setI(k)}
              className={`h-7 rounded-full px-3 text-[12.5px] font-semibold ${k === i ? "bg-cobalt text-white" : "text-faint hover:text-white"}`}
            >
              {s.label}
            </button>
          ))}
          <div className="flex-1" />
          <CopyButton text={cur.code} dark />
        </div>
        <pre className="m-0 overflow-x-auto px-4 py-4 font-mono text-[12.5px] leading-relaxed text-[#E4E4E7]">{cur.code}</pre>
      </div>
      <div className="overflow-hidden rounded-[16px] border border-line bg-white">
        <div className="flex items-center justify-between border-b border-page px-4 py-2.5 text-[13px] font-semibold">
          <span>{response.title}</span>
          <Chip size="sm" color="success">{response.status}</Chip>
        </div>
        <pre className="m-0 overflow-x-auto px-4 py-3 font-mono text-[12px] leading-relaxed text-ink-2">{response.body}</pre>
      </div>
    </div>
  );
}
