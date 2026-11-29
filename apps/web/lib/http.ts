import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import type { z } from "zod";
import { COOKIE, verifySession, type Role, type SessionUser } from "./auth";
import { one } from "./db";
import { env } from "./env";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
export const json = (data: unknown, init?: number | ResponseInit) =>
  NextResponse.json(data, typeof init === "number" ? { status: init } : init);

/** Wrap a route handler: maps HttpError/zod errors to JSON, hides internals. */
export function route<C = unknown>(fn: (req: NextRequest, ctx: C) => Promise<Response>) {
  return async (req: NextRequest, ctx: C) => {
    try {
      return await fn(req, ctx);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      if (e && typeof e === "object" && "issues" in e) return json({ error: "Invalid input", issues: (e as z.ZodError).issues.slice(0, 5) }, 400);
      console.error("[api]", req.method, req.nextUrl.pathname, e instanceof Error ? e.message : e);
      return json({ error: "Something went wrong" }, 500);
    }
  };
}

/** CSRF defence for cookie-authenticated mutations: Origin must be our own. */
export function assertSameOrigin(req: NextRequest) {
  if (req.method === "GET" || req.method === "HEAD") return;
  const origin = req.headers.get("origin");
  if (!origin) throw new HttpError(403, "Missing origin");
  const host = req.headers.get("host");
  const ok = origin === env.appUrl || (host && new URL(origin).host === host);
  if (!ok) throw new HttpError(403, "Cross-site request blocked");
}

/** Auth check for API routes. Every non-public route must call this. */
export async function apiUser(req: NextRequest, role?: Role): Promise<SessionUser> {
  assertSameOrigin(req);
  const s = verifySession((await cookies()).get(COOKIE)?.value);
  if (!s) throw new HttpError(401, "Sign in first");
  const u = await one<SessionUser>("SELECT id, email, name, role, channel, phone_verified FROM users WHERE id = $1", [s.uid]);
  if (!u) throw new HttpError(401, "Sign in first");
  if (role && u.role !== role) throw new HttpError(403, `Only ${role}s can do this`);
  return u;
}

export async function body<S extends z.ZodTypeAny>(req: NextRequest, schema: S, maxBytes = 64_000): Promise<z.infer<S>> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > maxBytes) throw new HttpError(413, "Request too large");
  const text = await req.text();
  if (text.length > maxBytes) throw new HttpError(413, "Request too large");
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new HttpError(400, "Invalid JSON");
  }
  return schema.parse(data);
}

export const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
export function uuidParam(s: string): string {
  if (!isUuid(s)) throw new HttpError(404, "Not found");
  return s;
}
