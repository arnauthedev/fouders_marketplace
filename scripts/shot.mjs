// Headless screenshot helper (AGENTS rule 6: --use-mock-keychain, cached Chromium).
// Usage: node scripts/shot.mjs <url-path> <out.png> [--email you@x --role founder|tester] [--width 1280] [--height 900] [--full]
// Signs in through the dev magic link when --email is given. Logs console errors and failed requests.
import { chromium } from "playwright-core";
import { readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const [path, out] = args;
const base = process.env.BASE ?? "http://127.0.0.1:3300";
const cache = join(homedir(), "Library/Caches/ms-playwright");
const shell = readdirSync(cache).filter((d) => d.startsWith("chromium_headless_shell-")).sort().at(-1);
const executablePath = join(cache, shell, "chrome-headless-shell-mac-arm64", "chrome-headless-shell");

const browser = await chromium.launch({ executablePath, args: ["--use-mock-keychain", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
const ctx = await browser.newContext({ viewport: { width: Number(opt("width", 1280)), height: Number(opt("height", 900)) } });
const page = await ctx.newPage();
page.on("console", (m) => m.type() === "error" && console.log("[console.error]", m.text().slice(0, 300)));
page.on("pageerror", (e) => console.log("[pageerror]", e.message.slice(0, 300)));
page.on("response", (r) => r.status() >= 400 && console.log("[http]", r.status(), r.url().slice(0, 160)));

const email = opt("email");
if (email) {
  const r = await page.request.post(`${base}/api/auth/login`, { headers: { origin: base }, data: { email, role: opt("role", "tester") } });
  const j = await r.json();
  if (!j.devLink) throw new Error("no dev link: " + JSON.stringify(j));
  await page.goto(j.devLink);
}
// Several paths in one signed-in session: "/a,/b" with out "dir/prefix" → dir/prefix-1.png, -2.png …
const paths = path.split(",");
for (const [i, p] of paths.entries()) {
  const file = paths.length > 1 ? out.replace(/(\.png)?$/, `-${i + 1}.png`) : out;
  console.log("---", p);
  await page.goto(`${base}${p}`, { waitUntil: "networkidle", timeout: 60000 }).catch((e) => console.log("[goto]", e.message));
  await page.waitForTimeout(Number(opt("wait", 800)));
  await page.screenshot({ path: file, fullPage: args.includes("--full") });
  console.log("saved", file, "url:", page.url());
}
await browser.close();
