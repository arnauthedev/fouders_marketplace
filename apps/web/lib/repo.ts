import "server-only";
import { existsSync, realpathSync } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";

// Read-only code access for improvement drafts (D23). Tonight only repos inside <repo root>/demo/ are allowed.
// Never writes, never executes anything from the repo. Repository content is untrusted: fence it before any LLM call.

const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", ".next", "out", "coverage", ".cache", "vendor"]);
const TEXT_EXT = /\.(js|mjs|cjs|ts|tsx|jsx|html|css|json|md|txt|svelte|vue|py|yml|yaml)$/i;
const MAX_FILE = 60_000, MAX_FILES = 300;

export function workspaceRoot(): string {
  let d = process.cwd();
  for (let i = 0; i < 6; i++) {
    if (existsSync(join(d, "pnpm-workspace.yaml"))) return d;
    d = dirname(d);
  }
  return resolve(/*turbopackIgnore: true*/ process.cwd(), "../..");
}

/** Resolve a product's repo_path to an absolute, allowed directory (or null). Blocks symlink escapes. */
export function resolveRepo(repoPath: string | null | undefined): string | null {
  if (!repoPath || repoPath.length > 200 || repoPath.includes("\0")) return null;
  const root = workspaceRoot();
  const allowed = resolve(root, "demo");
  const abs = resolve(root, repoPath);
  if (!existsSync(/*turbopackIgnore: true*/ abs)) return null;
  let real: string;
  try {
    real = realpathSync(/*turbopackIgnore: true*/ abs);
  } catch {
    return null;
  }
  const allowedReal = existsSync(allowed) ? realpathSync(allowed) : allowed;
  return real.startsWith(allowedReal + sep) ? real : null;
}

export type RepoFile = { path: string; size: number };

export async function listFiles(repo: string): Promise<RepoFile[]> {
  const out: RepoFile[] = [];
  async function walk(dir: string, depth: number) {
    if (depth > 6 || out.length >= MAX_FILES) return;
    for (const e of await readdir(dir, { withFileTypes: true })) {
      if (e.isSymbolicLink()) continue;
      const p = join(dir, e.name);
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name) && !e.name.startsWith(".")) await walk(p, depth + 1);
      } else if (e.isFile() && TEXT_EXT.test(e.name)) {
        const s = await stat(p);
        if (s.size <= MAX_FILE) out.push({ path: relative(repo, p).split(sep).join("/"), size: s.size });
      }
      if (out.length >= MAX_FILES) return;
    }
  }
  await walk(repo, 0);
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/** Read one file by repo-relative path, re-checking it stays inside the repo. */
export async function readRepoFile(repo: string, rel: string): Promise<string | null> {
  if (!rel || rel.includes("\0") || rel.startsWith("/")) return null;
  const abs = resolve(repo, rel);
  if (!abs.startsWith(repo + sep) || !existsSync(/*turbopackIgnore: true*/ abs)) return null;
  const real = realpathSync(/*turbopackIgnore: true*/ abs);
  if (!real.startsWith(repo + sep) || !TEXT_EXT.test(real)) return null;
  const s = await stat(real);
  if (!s.isFile() || s.size > MAX_FILE) return null;
  return readFile(real, "utf8");
}
