// Minimal line diff (LCS) → unified diff. Used to turn AI-proposed edits into a reviewable diff.
type Op = [" " | "-" | "+", string];

function lineOps(before: string, after: string): Op[] {
  const A = before.split("\n"), B = after.split("\n");
  const n = A.length, m = B.length;
  if (n * m > 4_000_000) throw new Error("File too large to diff");
  const L = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const ops: Op[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) { ops.push([" ", A[i]]); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) ops.push(["-", A[i++]]);
    else ops.push(["+", B[j++]]);
  }
  while (i < n) ops.push(["-", A[i++]]);
  while (j < m) ops.push(["+", B[j++]]);
  return ops;
}

export function unifiedDiff(file: string, before: string, after: string, ctx = 3): string {
  const ops = lineOps(before, after);
  const out = [`--- a/${file}`, `+++ b/${file}`];
  let k = 0, aLine = 1, bLine = 1;
  while (k < ops.length) {
    if (ops[k][0] === " ") { k++; aLine++; bLine++; continue; }
    let s = k, back = 0;
    while (s > 0 && ops[s - 1][0] === " " && back < ctx) { s--; back++; }
    let e = k, quiet = 0;
    while (e < ops.length && quiet <= ctx * 2) { quiet = ops[e][0] === " " ? quiet + 1 : 0; e++; }
    e = Math.min(ops.length, e - Math.max(0, quiet - ctx));
    const hunk = ops.slice(s, e);
    const aLen = hunk.filter((o) => o[0] !== "+").length, bLen = hunk.filter((o) => o[0] !== "-").length;
    out.push(`@@ -${aLine - back},${aLen} +${bLine - back},${bLen} @@`, ...hunk.map(([t, l]) => `${t}${l}`));
    for (let x = k; x < e; x++) { if (ops[x][0] !== "+") aLine++; if (ops[x][0] !== "-") bLine++; }
    k = e;
  }
  return out.length > 2 ? out.join("\n") : "";
}

export function diffStat(diff: string): { add: number; del: number } {
  let add = 0, del = 0;
  for (const l of diff.split("\n")) {
    if (l.startsWith("+++") || l.startsWith("---")) continue;
    if (l.startsWith("+")) add++;
    else if (l.startsWith("-")) del++;
  }
  return { add, del };
}
