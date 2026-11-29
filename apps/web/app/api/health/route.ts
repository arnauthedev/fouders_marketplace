import { env } from "@/lib/env";

// Public, no secrets: which build is live and which storage it uses (deploy checks).
export const dynamic = "force-dynamic";
export function GET() {
  return Response.json({ ok: true, commit: (process.env.RENDER_GIT_COMMIT ?? "local").slice(0, 7), storage: env.storageDriver, env: process.env.NODE_ENV });
}
