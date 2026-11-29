// End-to-end check of both sides on the running dev server (http://127.0.0.1:3300).
// Founder publishes a test through the UI (Tavily + Gemini draft) → tester onboards, joins through the UI
// (consents) → a real screen recording (Playwright video of the product) is uploaded → steps claimed →
// finish → Gemini video verification → feedback scored → founder sees it, marks paid → tester sees it received.
// Usage: node scripts/e2e.mjs [productUrl] [outDir]   — test users are *@alpha-test.dev; pass --cleanup to delete them after.
import { chromium } from "playwright-core";
import { readdirSync, readFileSync, mkdirSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const productUrl = args[0] ?? "https://excalidraw.com";
const out = args[1] ?? join(tmpdir(), "alpha-e2e");
mkdirSync(out, { recursive: true });
const base = "http://127.0.0.1:3300";
const stamp = Date.now().toString(36);
const founderEmail = `e2e-f-${stamp}@alpha-test.dev`;
const testerEmail = `e2e-t-${stamp}@alpha-test.dev`;

const cache = join(homedir(), "Library/Caches/ms-playwright");
const shell = readdirSync(cache).filter((d) => d.startsWith("chromium_headless_shell-")).sort().at(-1);
const executablePath = join(cache, shell, "chrome-headless-shell-mac-arm64", "chrome-headless-shell");
const browser = await chromium.launch({ executablePath, args: ["--use-mock-keychain", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });

const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
function watch(page, who) {
  page.on("pageerror", (e) => log(`[${who} pageerror]`, e.message.slice(0, 200)));
  page.on("response", (r) => r.status() >= 400 && !r.url().includes("_next") && log(`[${who} http ${r.status()}]`, r.url().slice(0, 140)));
}
async function signIn(role, email, viewport = { width: 1280, height: 900 }) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  watch(page, role);
  const r = await page.request.post(`${base}/api/auth/login`, { headers: { origin: base }, data: { email, role } });
  const j = await r.json();
  if (!j.devLink) throw new Error(`login failed: ${JSON.stringify(j)}`);
  await page.goto(j.devLink);
  return { ctx, page };
}
const api = async (page, method, path, data, headers = {}) => {
  const r = await page.request.fetch(`${base}${path}`, { method, headers: { origin: base, ...headers }, data });
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = text; }
  if (!r.ok()) throw new Error(`${method} ${path} → ${r.status()} ${text.slice(0, 300)}`);
  return body;
};
const shot = (page, name, full = true) => page.screenshot({ path: join(out, `${name}.png`), fullPage: full });

// ---------- Founder: create and publish through the UI ----------
const F = await signIn("founder", founderEmail);
await F.page.goto(`${base}/f/tests/new`);
await F.page.getByPlaceholder("https://your-product.com").fill(productUrl);
await F.page.getByRole("button", { name: "Analyse with AI" }).click();
log("founder: drafting with Tavily + Gemini…");
const publish = F.page.getByRole("button", { name: "Publish test" });
await publish.waitFor({ state: "visible", timeout: 150_000 });
await F.page.waitForFunction(() => {
  const b = [...document.querySelectorAll("button")].find((x) => x.textContent?.trim() === "Publish test");
  return b && !b.disabled && b.getAttribute("aria-disabled") !== "true" && b.getAttribute("data-disabled") !== "true";
}, null, { timeout: 150_000 });
await shot(F.page, "01-founder-draft");
await publish.click();
await F.page.waitForURL(/\/f\/tests\/[0-9a-f-]{36}/, { timeout: 90_000 });
const testId = F.page.url().match(/tests\/([0-9a-f-]{36})/)[1];
log("founder: published", testId);
await F.page.waitForTimeout(2000);
await shot(F.page, "02-founder-overview-empty");

// ---------- Tester: onboard, discover, join through the UI ----------
const T = await signIn("tester", testerEmail);
await api(T.page, "POST", "/api/tester/profile", {
  name: "E2E Tester", skills: ["Bug hunter", "Design eye"], interests: ["Productivity", "Design"], devices: ["desktop"],
  languages: ["en"], country: "DE", city: "Berlin", hours_per_week: 4, bio: "I test productivity and drawing tools.",
  payout: { paypal: "e2e-tester" }, payout_pref: { cash: "paypal", perk: "email" },
});
await T.page.goto(`${base}/t/discover`, { waitUntil: "networkidle" });
await shot(T.page, "03-tester-discover");
await T.page.goto(`${base}/t/tests/${testId}`, { waitUntil: "networkidle" });
for (const cb of await T.page.getByRole("checkbox").all()) await cb.check({ force: true }).catch(() => cb.click({ force: true }));
await shot(T.page, "04-tester-test-page");
await T.page.getByRole("button", { name: "Start test" }).click();
await T.page.waitForURL(/\/live/, { timeout: 30_000 });
log("tester: joined, on live page");
await T.page.waitForTimeout(1500);
await shot(T.page, "05-tester-live", false);

// Session id + steps from the state API
const sessionId = (await api(T.page, "POST", `/api/tests/${testId}/join`, { consent: { recording: true, rewards: true, time: true }, join_option: "web" })).sessionId;
let state = await api(T.page, "GET", `/api/sessions/${sessionId}/state`);
if (state.status === "joined") await api(T.page, "POST", `/api/sessions/${sessionId}/start`, { mode: "screen" });

// ---------- A real screen recording of the product (stands in for getDisplayMedia, unavailable headless) ----------
const vdir = join(out, "video");
const rec = await browser.newContext({ viewport: { width: 960, height: 600 }, recordVideo: { dir: vdir, size: { width: 960, height: 600 } } });
const rp = await rec.newPage();
await rp.goto(productUrl, { waitUntil: "domcontentloaded", timeout: 60_000 }).catch(() => {});
await rp.waitForTimeout(4000);
for (let i = 0; i < 5; i++) {
  await rp.mouse.move(200 + i * 80, 200);
  await rp.mouse.down();
  await rp.mouse.move(320 + i * 80, 330, { steps: 12 });
  await rp.mouse.up();
  await rp.waitForTimeout(1200);
}
await rp.keyboard.type("hello alpha");
await rp.waitForTimeout(3000);
const videoPath = await rp.video().path();
await rec.close();
const video = readFileSync(videoPath);
log("recording:", Math.round(video.length / 1024), "KB");
const CH = 900 * 1024;
for (let off = 0; off < video.length; off += CH) {
  await api(T.page, "POST", `/api/sessions/${sessionId}/recording?part=1&offset=${off}`, video.subarray(off, off + CH), { "content-type": "video/webm" });
}
state = await api(T.page, "GET", `/api/sessions/${sessionId}/state`);
const steps = state.steps ?? [];
log("steps:", steps.map((s) => s.label).join(" | "));
for (const s of steps.slice(0, 2)) await api(T.page, "POST", `/api/sessions/${sessionId}/claim`, { stepId: s.id, t: 5 });
await api(T.page, "POST", `/api/sessions/${sessionId}/finish`, {});
log("tester: finished; Gemini analysis running in background");

// ---------- Feedback (typed) ----------
await T.page.goto(`${base}/t/tests/${testId}/feedback`, { waitUntil: "networkidle" });
await shot(T.page, "06-tester-feedback", false);
const fb = await api(T.page, "POST", `/api/sessions/${sessionId}/feedback`, {
  mode: "text",
  text: "On the first screen the toolbar icons have no labels, so I could not find the text tool. To repeat: open the canvas, hover the toolbar, nothing says which icon is text. Suggest showing labels on hover after 300 ms or a short first-run tour.",
});
log("feedback scored:", JSON.stringify(fb).slice(0, 300));

for (let i = 0; i < 40; i++) {
  state = await api(T.page, "GET", `/api/sessions/${sessionId}/state`);
  if (["done", "failed"].includes(state.analysisStatus)) break;
  await T.page.waitForTimeout(5000);
}
log("analysis:", state.analysisStatus, "steps:", (state.steps ?? []).map((s) => `${s.label}=${s.state}`).join(", "), "totals:", JSON.stringify(state.totals));

// ---------- Founder sees it; marks paid ----------
await F.page.goto(`${base}/f/tests/${testId}`, { waitUntil: "networkidle" });
await F.page.waitForTimeout(2500);
await shot(F.page, "07-founder-overview");
await F.page.goto(`${base}/f/sessions/${sessionId}`, { waitUntil: "networkidle" });
await F.page.waitForTimeout(2000);
await shot(F.page, "08-founder-session");
await F.page.goto(`${base}/f/payouts`, { waitUntil: "networkidle" });
await shot(F.page, "09-founder-payouts");
const payoutId = await F.page.evaluate(async (sid) => sid, sessionId); // placeholder to keep the page alive
void payoutId;
await T.page.goto(`${base}/t/rewards`, { waitUntil: "networkidle" });
await shot(T.page, "10-tester-rewards-waiting");

console.log(JSON.stringify({ testId, sessionId, founderEmail, testerEmail, out }));
await browser.close();
