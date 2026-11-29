// Sample screen recordings for the Noteflow sample sessions, so the founder's video players have real footage.
// Records the actual Noteflow demo (http://127.0.0.1:3100) with headless Chromium, acting out each sample tester's
// story (scanned-PDF spinner, hunting for Share, long answers on iPhone), then moves that session's struggle,
// transcript and issue timestamps onto the clip's real timeline.
//
// Needs: the Noteflow demo running (node demo/noteflow/server.mjs) and the sample seed (pnpm --filter web seed).
// Run:   pnpm --filter web seed:recordings          Re-record: add --force
// The SDK is stubbed during recording, so no events reach ClickHouse. Clips are private: recordings/ (gitignored) and Postgres blob_chunks.
import pg from "pg";
import { chromium } from "playwright-core";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const NOTEFLOW = process.env.NOTEFLOW_URL ?? "http://127.0.0.1:3100";
const FORCE = process.argv.includes("--force");
const root = resolve(process.cwd(), process.env.RECORDINGS_DIR ?? "../../recordings");
const dir = join(root, "sessions");
mkdirSync(dir, { recursive: true });

// Same deterministic ids as seed.mjs.
const uid = (s) => {
  const h = createHash("sha1").update(`alpha-sample:${s}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

// Who gets a clip, and what they do in it.
const CAST = [
  { who: "aylin", variant: "A", name: "Aylin", plan: ["signup", "pdf", "paste", "cards", "share-hunt"] },
  { who: "ben", variant: "A", name: "Ben", plan: ["signup", "paste", "cards", "share-hunt"] },
  { who: "emma", variant: "B", name: "Emma", mobile: true, plan: ["signup", "paste", "cards", "long", "share-inline"] },
  { who: "ines", variant: "B", name: "Inès", plan: ["signup", "pdf", "paste", "cards"] },
  { who: "greta", variant: "A", name: "Greta", plan: ["signup", "paste", "cards", "share-hunt"] },
  { who: "diego", variant: "B", name: "Diego", plan: ["signup", "pdf", "paste"] },
  { who: "farid", variant: "A", name: "Farid", plan: ["signup", "pdf-giveup"] },
];
const KIND = (label) => (/spinner|pdf/i.test(label) ? "pdf" : /share/i.test(label) ? "share" : /long|scroll/i.test(label) ? "long" : null);

const NOTE = `Hypothesis testing. A hypothesis test asks whether an observed effect could be explained by chance alone.
The null hypothesis says there is no effect; the alternative says there is one. The p-value is the probability of seeing data at least this extreme if the null hypothesis is true.
A small p-value (below the significance level, often 0.05) means we reject the null hypothesis. A type I error is rejecting a true null hypothesis; a type II error is failing to reject a false one.
Statistical power is the probability of detecting a real effect, and it grows with sample size. Confidence intervals give a range of plausible values for the true effect size.`;
// A PDF with pages but no text layer (what a phone scan looks like to the importer).
const SCANNED_PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n" +
  "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
);

const SDK_STUB = (variant) => `window.alpha = { step(){}, track(){}, identify(){}, page(){}, variant: async (k, arms) => (arms && arms.includes("${variant}") ? "${variant}" : arms?.[0]) };`;
// Headless video has no mouse pointer; draw one so viewers can follow the tester.
const CURSOR = `addEventListener("DOMContentLoaded", () => {
  const c = document.createElement("div");
  c.style.cssText = "position:fixed;left:0;top:0;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:rgba(229,72,77,.35);border:2px solid #e5484d;z-index:2147483647;pointer-events:none;transition:transform .05s";
  document.body.appendChild(c);
  addEventListener("mousemove", (e) => { c.style.left = e.clientX + "px"; c.style.top = e.clientY + "px"; }, true);
  addEventListener("mousedown", () => (c.style.transform = "scale(.7)"), true);
  addEventListener("mouseup", () => (c.style.transform = ""), true);
});`;

async function wander(page, ms, box = { x: 200, y: 150, w: 800, h: 450 }) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    await page.mouse.move(box.x + Math.random() * box.w, box.y + Math.random() * box.h, { steps: 18 });
    await page.waitForTimeout(350 + Math.random() * 500);
  }
}
async function clickEl(page, sel) {
  const el = page.locator(sel).first();
  const b = await el.boundingBox();
  if (b) await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 20 });
  await page.waitForTimeout(250);
  await el.click();
}

async function record(browser, c, sessionId) {
  const vdir = join(dir, `.tmp-${c.who}`);
  rmSync(vdir, { recursive: true, force: true });
  const size = c.mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 };
  const ctx = await browser.newContext({ viewport: size, ...(c.mobile ? { isMobile: true, hasTouch: false, deviceScaleFactor: 1 } : {}), recordVideo: { dir: vdir, size } });
  await ctx.route(/\/sdk\.js(\?|$)/, (r) => r.fulfill({ contentType: "text/javascript", body: SDK_STUB(c.variant) }));
  await ctx.route(/\/api\/(ingest|sdk)\b/, (r) => r.fulfill({ status: 204, body: "" }));
  await ctx.addInitScript(CURSOR);
  const page = await ctx.newPage();
  const t0 = Date.now();
  const marks = {};
  const mark = (k) => (marks[k] ??= (Date.now() - t0) / 1000);
  await page.goto(NOTEFLOW, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);

  for (const step of c.plan) {
    if (step === "signup") {
      await page.locator("#name").waitFor();
      await clickEl(page, "#name");
      await page.keyboard.type(c.name, { delay: 90 });
      await clickEl(page, "#email");
      await page.keyboard.type(`${c.who}@uni.example`, { delay: 45 });
      await clickEl(page, '[data-alpha="signup-submit"]');
      mark("signup");
      await page.waitForTimeout(1500);
    }
    if (step === "pdf" || step === "pdf-giveup") {
      if (!page.url().includes("#/import")) { await clickEl(page, '[data-alpha="import-note"]'); await page.waitForTimeout(900); }
      await clickEl(page, '[data-alpha="tab-pdf"]');
      await page.waitForTimeout(800);
      await page.locator("#pdf-input").setInputFiles({ name: "stats-lecture-week3.pdf", mimeType: "application/pdf", buffer: SCANNED_PDF });
      mark("pdf");
      await wander(page, step === "pdf-giveup" ? 16_000 : 11_000, c.mobile ? { x: 40, y: 200, w: 300, h: 300 } : { x: 300, y: 250, w: 600, h: 260 });
      if (step === "pdf-giveup") break;
    }
    if (step === "paste") {
      if (!page.url().includes("#/import")) { await clickEl(page, '[data-alpha="import-note"]'); await page.waitForTimeout(800); }
      await clickEl(page, '[data-alpha="tab-paste"]');
      await clickEl(page, "#note-text");
      await page.locator("#note-text").fill(NOTE.slice(0, -60));
      await page.keyboard.type(NOTE.slice(-60), { delay: 25 });
      await page.waitForTimeout(600);
      await clickEl(page, '[data-alpha="save-note"]');
      mark("import");
      await page.waitForTimeout(1600);
      if (!page.url().includes("#/note/")) { await clickEl(page, '[data-alpha="open-note"]'); await page.waitForTimeout(1000); }
    }
    if (step === "cards") {
      await clickEl(page, '[data-alpha="make-flashcards"]');
      mark("cards");
      await page.waitForTimeout(1200);
      await page.mouse.wheel(0, 380);
      await page.waitForTimeout(1800);
      await page.mouse.wheel(0, -380);
      await page.waitForTimeout(900);
    }
    if (step === "long") {
      await page.goto(`${NOTEFLOW}/#/review`);
      await page.waitForTimeout(1000);
      const tomorrow = page.locator("#tomorrow");
      if (await tomorrow.count()) { await clickEl(page, "#tomorrow"); await page.waitForTimeout(900); }
      await clickEl(page, "#show");
      mark("long");
      for (let i = 0; i < 4; i++) { await page.mouse.move(195, 420, { steps: 8 }); await page.mouse.wheel(0, 160); await page.waitForTimeout(700); }
      await page.mouse.wheel(0, -640);
      await page.waitForTimeout(800);
      if (await page.locator("#good").count()) await clickEl(page, "#good");
      await page.waitForTimeout(800);
      await page.goBack().catch(() => {});
      await page.waitForTimeout(900);
    }
    if (step === "share-hunt") {
      mark("share");
      const h1 = await page.locator("h1").first().boundingBox();
      if (h1) { await page.mouse.move(h1.x + h1.width + 40, h1.y + h1.height / 2, { steps: 25 }); await page.waitForTimeout(1400); }
      await page.mouse.move(640, 120, { steps: 25 }); await page.waitForTimeout(900);
      await page.mouse.wheel(0, 300); await page.waitForTimeout(1200);
      await page.mouse.move(500, 520, { steps: 20 }); await page.waitForTimeout(1000);
      await page.mouse.wheel(0, -300); await page.waitForTimeout(1300);
      await wander(page, 3000, { x: 300, y: 80, w: 700, h: 160 });
      await clickEl(page, '[data-alpha="note-menu"]');
      await page.waitForTimeout(1300);
      await clickEl(page, '[data-alpha="share-menu"]');
      await page.waitForTimeout(2200);
    }
    if (step === "share-inline") {
      if (await page.locator('[data-alpha="share-inline"]').count()) {
        await clickEl(page, '[data-alpha="share-inline"]');
        mark("share-ok");
        await page.waitForTimeout(2000);
      }
    }
  }
  await page.waitForTimeout(1500);
  const dur = (Date.now() - t0) / 1000;
  const tmpPath = await page.video().path();
  await ctx.close();
  const file = join(dir, `${sessionId}.webm`);
  renameSync(tmpPath, file);
  rmSync(vdir, { recursive: true, force: true });
  const timeline = { marks, dur, recordedAt: new Date().toISOString() };
  writeFileSync(join(dir, `${sessionId}.timeline.json`), JSON.stringify(timeline));
  return timeline;
}

/** Piecewise-linear map from the seed's story timeline onto the clip. Anchors: 0, each struggle → its mark, end → clip end. */
function mapper(anchors, end, dur) {
  const pts = [[0, 0], ...anchors.sort((a, b) => a[0] - b[0]), [Math.max(end, ...anchors.map((a) => a[0] + 1)), Math.max(1, dur - 1)]];
  return (t) => {
    for (let i = 1; i < pts.length; i++) {
      const [a0, b0] = pts[i - 1], [a1, b1] = pts[i];
      if (t <= a1) return Math.round((b0 + ((t - a0) / Math.max(1e-9, a1 - a0)) * (b1 - b0)) * 10) / 10;
    }
    return Math.round((dur - 1) * 10) / 10;
  };
}

const cache = join(homedir(), "Library/Caches/ms-playwright");
const shell = readdirSync(cache).filter((d) => d.startsWith("chromium_headless_shell-")).sort().at(-1);
const executablePath = join(cache, shell, "chrome-headless-shell-mac-arm64", "chrome-headless-shell");

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
let browser = null;
try {
  for (const c of CAST) {
    const sid = uid(`session:noteflow:${c.who}`);
    const s = (await db.query("SELECT id, transcript, analysis FROM sessions WHERE id = $1 AND is_sample", [sid])).rows[0];
    if (!s) { console.log(`skip ${c.who}: sample session not found (run the seed first)`); continue; }
    const file = join(dir, `${sid}.webm`);
    const tlFile = join(dir, `${sid}.timeline.json`);
    let tl;
    if (!FORCE && existsSync(file) && existsSync(tlFile)) {
      tl = JSON.parse(readFileSync(tlFile, "utf8"));
      console.log(`${c.who}: reusing clip (${Math.round(tl.dur)} s)`);
    } else {
      if (!browser) {
        const ok = await fetch(NOTEFLOW).then((r) => r.ok).catch(() => false);
        if (!ok) { console.log(`skip ${c.who}: no clip yet and Noteflow isn't running at ${NOTEFLOW} (start it: node demo/noteflow/server.mjs)`); continue; }
        browser = await chromium.launch({ executablePath, args: ["--use-mock-keychain"] });
      }
      tl = await record(browser, c, sid);
      console.log(`${c.who}: recorded ${Math.round(tl.dur)} s · ${Math.round(statSync(file).size / 1024)} KB · marks ${JSON.stringify(tl.marks)}`);
    }
    // Re-time this session's story onto the clip. Old times come from the seed (re-running is safe: mapped times map to themselves).
    const struggles = s.analysis?.struggles ?? [];
    const transcript = Array.isArray(s.transcript) ? s.transcript : [];
    const anchors = [];
    for (const st of struggles) {
      const k = KIND(st.label);
      const m = k === "pdf" ? tl.marks.pdf : k === "share" ? tl.marks.share : k === "long" ? tl.marks.long : null;
      if (m != null) anchors.push([Number(st.t), Math.max(0, m + 1)]);
    }
    const end = Math.max(1, ...transcript.map((l) => Number(l.t) || 0), ...struggles.map((x) => Number(x.t) || 0), ...(s.analysis?.steps ?? []).map((x) => Number(x.t) || 0));
    const map = mapper(anchors, end, tl.dur);
    const analysis = {
      ...s.analysis,
      struggles: struggles.map((x) => ({ ...x, t: map(Number(x.t)) })),
      steps: (s.analysis?.steps ?? []).map((x) => ({ ...x, t: x.t == null ? x.t : map(Number(x.t)) })),
    };
    const bytes = statSync(file).size;
    const key = `sessions/${sid}.webm`;
    // Also store the clip in Postgres (STORAGE_DRIVER=postgres, used when hosted, D33): 1 MB chunks.
    const buf = readFileSync(file);
    await db.query("DELETE FROM blob_chunks WHERE key = $1", [key]);
    for (let i = 0, seq = 0; i < buf.length; i += 1024 * 1024, seq++) {
      await db.query("INSERT INTO blob_chunks (key, seq, data) VALUES ($1, $2, $3)", [key, seq, buf.subarray(i, i + 1024 * 1024)]);
    }
    await db.query(
      `UPDATE sessions SET recording_key = $2, recording_mime = 'video/webm', recording_deleted = false, recording_mode = 'screen',
         recording_parts = $3, transcript = $4, analysis = $5 WHERE id = $1`,
      [sid, key, JSON.stringify([{ key, bytes, mime: "video/webm" }]), JSON.stringify(transcript.map((l) => ({ ...l, t: map(Number(l.t)) }))), JSON.stringify(analysis)],
    );
    // Issue moments and quotes that point into this session.
    const issues = (await db.query("SELECT id, moments FROM issues WHERE is_sample AND moments::text LIKE '%' || $1 || '%'", [sid])).rows;
    for (const i of issues) {
      const moments = (i.moments ?? []).map((m) => (m.session_id === sid ? { ...m, t: map(Number(m.t)) } : m));
      await db.query("UPDATE issues SET moments = $2 WHERE id = $1", [i.id, JSON.stringify(moments)]);
    }
    // Improve evidence and any AI "moment to watch" that point into this session.
    for (const r of (await db.query("SELECT id, evidence FROM improve_issues WHERE evidence::text LIKE '%' || $1 || '%'", [sid])).rows) {
      const ev = (r.evidence ?? []).map((e) => (e.session_id === sid && e.t != null ? { ...e, t: map(Number(e.t)) } : e));
      await db.query("UPDATE improve_issues SET evidence = $2 WHERE id = $1", [r.id, JSON.stringify(ev)]);
    }
    for (const r of (await db.query("SELECT id, result FROM analyses WHERE result->'moment'->>'session_id' = $1::text", [sid])).rows) {
      await db.query("UPDATE analyses SET result = $2 WHERE id = $1", [r.id, JSON.stringify({ ...r.result, moment: { ...r.result.moment, t: map(Number(r.result.moment.t)) } })]);
    }
  }
} finally {
  await browser?.close();
  await db.end();
}
