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

let instance: Storage | null = null;
export function storage(): Storage {
  if (instance) return instance;
  if (env.storageDriver !== "local") throw new Error(`Storage driver "${env.storageDriver}" not implemented yet (D19: S3-compatible driver later)`);
  return (instance = new LocalStorage());
}
