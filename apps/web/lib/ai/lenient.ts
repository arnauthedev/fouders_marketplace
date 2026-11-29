import { z } from "zod";

// Tolerant schemas for model output: truncate instead of rejecting, accept a single item where a list is expected.
export const str = (n: number) =>
  z.preprocess((v) => (v === null || v === undefined ? "" : typeof v === "string" ? v : JSON.stringify(v)), z.string()).transform((s) => s.slice(0, n));
export const list = <T extends z.ZodTypeAny>(item: T, n: number) =>
  z.preprocess((v) => (Array.isArray(v) ? v.slice(0, n) : v === null || v === undefined || v === "" ? [] : [v]), z.array(item));
export const num = (min: number, max: number, dflt: number) =>
  z.preprocess((v) => (v === null || v === undefined || v === "" || Number.isNaN(Number(v)) ? dflt : Math.max(min, Math.min(max, Number(v)))), z.number());
export const bool = (dflt = false) =>
  z.preprocess((v) => (typeof v === "boolean" ? v : v === "true" ? true : v === "false" ? false : dflt), z.boolean());

/** Errors from the model layer must not look like a user input error (400). */
export class AiUnavailable extends Error {}
