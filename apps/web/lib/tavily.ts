import "server-only";
import { env } from "./env";

export type TavilyResult = { title: string; url: string; content: string; score?: number };

export async function tavilySearch(query: string, opts: { max_results?: number; search_depth?: "basic" | "advanced"; include_answer?: boolean; include_domains?: string[] } = {}) {
  const r = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${env.tavilyKey}` },
    body: JSON.stringify({ query: query.slice(0, 380), max_results: opts.max_results ?? 5, search_depth: opts.search_depth ?? "basic", include_answer: opts.include_answer ?? false, include_domains: opts.include_domains }),
    signal: AbortSignal.timeout(25_000),
  });
  if (!r.ok) throw new Error(`Tavily search HTTP ${r.status}`);
  const j = await r.json();
  return { answer: (j.answer as string | undefined) ?? "", results: (j.results ?? []) as TavilyResult[] };
}

/** Read a product page (the founder's pasted link). */
export async function tavilyExtract(url: string): Promise<{ url: string; raw_content: string } | null> {
  const r = await fetch("https://api.tavily.com/extract", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${env.tavilyKey}` },
    body: JSON.stringify({ urls: [url], extract_depth: "basic" }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!r.ok) throw new Error(`Tavily extract HTTP ${r.status}`);
  const j = await r.json();
  const first = j.results?.[0];
  return first ? { url: first.url, raw_content: String(first.raw_content ?? "").slice(0, 30_000) } : null;
}
