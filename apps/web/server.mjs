// Alpha web server: Next.js + a WebSocket bridge for realtime voice (Gradium STT/TTS).
// Binds to 127.0.0.1 only (AGENTS rule 3). Run: pnpm dev  (loads ../../.env.local)
import { createServer } from "node:http";
import { stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import next from "next";
import { WebSocketServer } from "ws";

const dev = process.env.NODE_ENV !== "production";
const hostname = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 3000);

const app = next({ dev, hostname, port, dir: fileURLToPath(new URL(".", import.meta.url)) });
await app.prepare();
const handle = app.getRequestHandler();
const nextUpgrade = app.getUpgradeHandler();

const wss = new WebSocketServer({ noServer: true, maxPayload: 512 * 1024 });
const handlerUrl = new URL("./server/ws.mjs", import.meta.url);

// In dev the handler module is re-imported when its file changes, so it can be edited without a restart.
async function loadHandler() {
  const v = dev ? (await stat(handlerUrl)).mtimeMs : 0;
  return import(`${handlerUrl.href}?v=${v}`);
}

const allowedOrigins = new Set([process.env.APP_URL?.replace(/\/$/, ""), `http://${hostname}:${port}`, `http://localhost:${port}`].filter(Boolean));

const server = createServer((req, res) => handle(req, res));
server.on("upgrade", async (req, socket, head) => {
  const url = new URL(req.url ?? "/", "http://local");
  if (!url.pathname.startsWith("/ws/")) return nextUpgrade(req, socket, head);
  if (!allowedOrigins.has(req.headers.origin ?? "")) {
    socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
    return socket.destroy();
  }
  try {
    const mod = await loadHandler();
    wss.handleUpgrade(req, socket, head, (ws) => {
      Promise.resolve(mod.default(ws, req, url)).catch((e) => {
        console.error("[ws]", e?.message ?? e);
        try { ws.close(1011, "error"); } catch {}
      });
    });
  } catch (e) {
    console.error("[ws] handler load failed:", e?.message ?? e);
    socket.destroy();
  }
});

server.listen(port, hostname, () => console.log(`> Alpha ready on http://${hostname}:${port} (${dev ? "dev" : "production"})`));

// Daily sourcing job (D33): one reminder after 3 days, delete non-responders' data after 14 days. Idempotent, so an hourly tick is safe.
if (process.env.CRON_SECRET) {
  const tick = () =>
    fetch(`http://${hostname}:${port}/api/cron/sourcing`, { method: "POST", headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } })
      .then((r) => r.json()).then((j) => (j.reminded || j.deleted) && console.log("[cron] sourcing", j))
      .catch((e) => console.error("[cron] sourcing failed:", e?.message ?? e));
  setTimeout(tick, 60_000).unref();
  setInterval(tick, 60 * 60 * 1000).unref();
}
