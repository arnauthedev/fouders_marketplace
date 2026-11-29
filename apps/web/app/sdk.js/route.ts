import { readFile } from "node:fs/promises";
import { join } from "node:path";

// Serves packages/sdk/alpha.js at /sdk.js (public, cacheable for a few minutes).
let cached: { body: string; at: number } | null = null;

export async function GET() {
  if (!cached || process.env.NODE_ENV !== "production" || Date.now() - cached.at > 300_000) {
    cached = { body: await readFile(join(process.cwd(), "../../packages/sdk/alpha.js"), "utf8"), at: Date.now() };
  }
  return new Response(cached.body, {
    headers: {
      "content-type": "application/javascript; charset=utf-8",
      "access-control-allow-origin": "*",
      "cache-control": "public, max-age=300",
      "x-content-type-options": "nosniff",
    },
  });
}
