import { z } from "zod";
import { route, json, body, apiUser } from "@/lib/http";
import { matchingTesterCount } from "@/lib/founder-queries";

const Body = z.object({
  general: z.boolean().default(false),
  devices: z.array(z.string().max(20)).max(10).default([]),
  languages: z.array(z.string().max(5)).max(10).default([]),
  countries: z.array(z.string().regex(/^[A-Za-z]{2}$/)).max(30).default([]),
});
export const POST = route(async (req) => {
  await apiUser(req, "founder");
  return json(await matchingTesterCount(await body(req, Body, 3000)));
});
