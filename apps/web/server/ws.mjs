// WebSocket handler (hot-reloaded in dev). Filled in by the voice work: /ws/stt and /ws/interview.
export default async function handle(ws, _req, url) {
  ws.send(JSON.stringify({ type: "error", message: `No handler for ${url.pathname} yet` }));
  ws.close(1008, "not implemented");
}
