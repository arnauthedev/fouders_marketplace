import "server-only";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, stat, unlink, appendFile, readFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import { env } from "../env";

// D19: every recording read/write goes through this interface. Nothing else touches file paths.
export interface Storage {
  put(key: string, data: Buffer | Uint8Array): Promise<void>;
  append(key: string, data: Buffer | Uint8Array): Promise<void>;
  read(key: string): Promise<Buffer>;
  getStream(key: string, range?: { start: number; end: number }): Promise<{ stream: ReadableStream; size: number }>;
  size(key: string): Promise<number>;
  delete(key: string): Promise<void>;
  /** Cloud drivers return a short-lived signed URL; the local driver returns an app route that re-checks auth. */
  signedUrl(key: string, appRoute: string): Promise<string>;
}

const KEY_RE = /^[a-z0-9][a-z0-9/_.-]{0,200}$/i;

class LocalStorage implements Storage {
  private root = resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.RECORDINGS_DIR ?? "../../recordings");
  private path(key: string) {
    if (!KEY_RE.test(key) || key.includes("..")) throw new Error("Invalid storage key");
    const p = resolve(join(this.root, key));
    if (!p.startsWith(this.root + sep)) throw new Error("Invalid storage key");
    return p;
  }
  private async ensureDir(p: string) {
    await mkdir(p.slice(0, p.lastIndexOf(sep)), { recursive: true });
  }
  async put(key: string, data: Buffer | Uint8Array) {
    const p = this.path(key);
    await this.ensureDir(p);
    await new Promise<void>((res, rej) => {
      const w = createWriteStream(p, { mode: 0o600 });
      w.on("error", rej).on("finish", () => res());
      w.end(data);
    });
  }
  async append(key: string, data: Buffer | Uint8Array) {
    const p = this.path(key);
    await this.ensureDir(p);
    await appendFile(p, data, { mode: 0o600 });
  }
  async read(key: string) {
    return readFile(this.path(key));
  }
  async size(key: string) {
    return (await stat(this.path(key))).size;
  }
  async getStream(key: string, range?: { start: number; end: number }) {
    const p = this.path(key);
    const size = (await stat(p)).size;
    const node = createReadStream(p, range);
    return { stream: Readable.toWeb(node) as unknown as ReadableStream, size };
  }
  async delete(key: string) {
    await unlink(this.path(key)).catch(() => {});
  }
  async signedUrl(_key: string, appRoute: string) {
    return appRoute;
  }
}

/** D33: recordings as 1 MB chunks in Postgres (hosting without a persistent disk). Private: only app routes read them. */
class PostgresStorage implements Storage {
  private static CHUNK = 1024 * 1024;
  private check(key: string) {
    if (!KEY_RE.test(key) || key.includes("..")) throw new Error("Invalid storage key");
    return key;
  }
  private async db() { return import("../db"); }
  async put(key: string, data: Buffer | Uint8Array) {
    const { tx } = await this.db();
    const buf = Buffer.from(data);
    await tx(async (c) => {
      await c.query("DELETE FROM blob_chunks WHERE key = $1", [this.check(key)]);
      for (let i = 0, seq = 0; i < buf.length || seq === 0; i += PostgresStorage.CHUNK, seq++) {
        await c.query("INSERT INTO blob_chunks (key, seq, data) VALUES ($1, $2, $3)", [key, seq, buf.subarray(i, i + PostgresStorage.CHUNK)]);
      }
    });
  }
  async append(key: string, data: Buffer | Uint8Array) {
    const { tx } = await this.db();
    const buf = Buffer.from(data);
    await tx(async (c) => {
      await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [this.check(key)]); // one appender per key at a time
      let seq = (await c.query<{ n: number }>("SELECT COALESCE(max(seq) + 1, 0)::int AS n FROM blob_chunks WHERE key = $1", [key])).rows[0].n;
      for (let i = 0; i < buf.length; i += PostgresStorage.CHUNK, seq++) {
        await c.query("INSERT INTO blob_chunks (key, seq, data) VALUES ($1, $2, $3)", [key, seq, buf.subarray(i, i + PostgresStorage.CHUNK)]);
      }
    });
  }
  private async layout(key: string) {
    const { q } = await this.db();
    const rows = await q<{ seq: number; len: number }>("SELECT seq, octet_length(data)::int AS len FROM blob_chunks WHERE key = $1 ORDER BY seq", [this.check(key)]);
    if (!rows.length) throw Object.assign(new Error("Not found"), { code: "ENOENT" });
    let off = 0;
    return rows.map((r) => { const o = { seq: r.seq, start: off, len: r.len }; off += r.len; return o; });
  }
  async size(key: string) {
    const l = await this.layout(key);
    return l.reduce((a, c) => a + c.len, 0);
  }
  async read(key: string) {
    const { q } = await this.db();
    const rows = await q<{ data: Buffer }>("SELECT data FROM blob_chunks WHERE key = $1 ORDER BY seq", [this.check(key)]);
    if (!rows.length) throw Object.assign(new Error("Not found"), { code: "ENOENT" });
    return Buffer.concat(rows.map((r) => r.data));
  }
  async getStream(key: string, range?: { start: number; end: number }) {
    const l = await this.layout(key);
    const size = l.reduce((a, c) => a + c.len, 0);
    const start = range?.start ?? 0;
    const end = Math.min(range?.end ?? size - 1, size - 1);
    const need = l.filter((c) => c.start <= end && c.start + c.len > start);
    const { q } = await this.db();
    let i = 0;
    const stream = new ReadableStream<Uint8Array>({
      async pull(ctrl) {
        const c = need[i++];
        if (!c) return ctrl.close();
        const row = (await q<{ data: Buffer }>("SELECT data FROM blob_chunks WHERE key = $1 AND seq = $2", [key, c.seq]))[0];
        const from = Math.max(0, start - c.start), to = Math.min(c.len, end - c.start + 1);
        ctrl.enqueue(new Uint8Array(row.data.subarray(from, to)));
      },
    });
    return { stream, size };
  }
  async delete(key: string) {
    const { q } = await this.db();
    await q("DELETE FROM blob_chunks WHERE key = $1", [this.check(key)]);
  }
  async signedUrl(_key: string, appRoute: string) {
    return appRoute;
  }
}

let instance: Storage | null = null;
export function storage(): Storage {
  if (instance) return instance;
  if (env.storageDriver === "postgres") return (instance = new PostgresStorage());
  if (env.storageDriver !== "local") throw new Error(`Storage driver "${env.storageDriver}" is not available (use "local" or "postgres")`);
  return (instance = new LocalStorage());
}
