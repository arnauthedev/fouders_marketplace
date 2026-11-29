// Builds lib/geo/world.json from @svg-maps/world (CC BY 4.0, Victor Cazanave): absolute coordinates,
// simplified (Ramer–Douglas–Peucker) and rounded so the founder map ships ~10× smaller.
// Run: node scripts/build-world-map.mjs
import { writeFileSync } from "node:fs";
import world from "@svg-maps/world";

const TOL = 0.35; // px in the 1010×666 viewBox
const MIN_AREA = 1.2; // drop islets smaller than this (px²), but always keep a country's largest ring

function rings(path) {
  const tok = path.match(/[mz]|-?\d*\.?\d+(?:e-?\d+)?/gi);
  const out = []; let cur = null; let x = 0, y = 0, sx = 0, sy = 0, i = 0, first = false;
  while (i < tok.length) {
    const t = tok[i];
    if (t === "m" || t === "M") { if (cur) out.push(cur); cur = []; first = true; i++; continue; }
    if (t === "z" || t === "Z") { if (cur) out.push(cur); cur = null; x = sx; y = sy; i++; continue; }
    const dx = Number(t), dy = Number(tok[i + 1]); i += 2;
    if (!cur) cur = [];
    x += dx; y += dy;
    if (first) { sx = x; sy = y; first = false; }
    cur.push([x, y]);
  }
  if (cur?.length) out.push(cur);
  return out;
}
function rdp(pts, tol) {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(); const [ax, ay] = pts[a], [bx, by] = pts[b];
    const L = Math.hypot(bx - ax, by - ay) || 1e-9; let md = 0, mi = -1;
    for (let k = a + 1; k < b; k++) { const d = Math.abs((bx - ax) * (ay - pts[k][1]) - (ax - pts[k][0]) * (by - ay)) / L; if (d > md) { md = d; mi = k; } }
    if (md > tol) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, k) => keep[k]);
}
const area = (r) => Math.abs(r.reduce((s, p, k) => { const q = r[(k + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
const f = (n) => (Math.round(n * 10) / 10).toString();

const locations = world.locations.map((l) => {
  const rs = rings(l.path).map((r) => ({ r, a: area(r) }));
  const big = Math.max(...rs.map((x) => x.a));
  const d = rs
    .filter((x) => x.a >= MIN_AREA || x.a === big)
    .map(({ r }) => { const s = rdp(r, TOL); return "M" + s.map((p) => `${f(p[0])} ${f(p[1])}`).join("L") + "Z"; })
    .join("");
  const xs = rs.flatMap((x) => x.r.map((p) => p[0])), ys = rs.flatMap((x) => x.r.map((p) => p[1]));
  return { id: l.id.toUpperCase(), name: l.name, d, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map((n) => Math.round(n)) };
});
const out = { source: "@svg-maps/world 2.0.0 · CC BY 4.0 · Victor Cazanave", viewBox: world.viewBox, locations };
const json = JSON.stringify(out);
writeFileSync(new URL("../lib/geo/world.json", import.meta.url), json);
console.log(locations.length, "countries,", Math.round(json.length / 1024), "KB");
