// node simulate.cjs run <out.csv> <seed> <B> <cells>     cells: shape:k:T:R2:reps joined by commas
// node simulate.cjs table <csv...>                       tables and the rule of PROTOCOL.md
"use strict";
const fs = require("fs"), path = require("path"), P = require(path.join(__dirname, "../../shared/r2-interval.js")), { boot } = require("./bootstrap.cjs");
const [, , mode, ...arg] = process.argv, mean = a => a.reduce((s, x) => s + x, 0) / a.length;
if (mode === "run") {
  const [out, seed, B, cells] = arg; let a = (+seed * 1000003) >>> 0;
  const U = () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return (((t ^ (t >>> 14)) >>> 0) + 0.5) / 4294967296; };
  const Z = () => Math.sqrt(-2 * Math.log(U())) * Math.cos(2 * Math.PI * U());
  fs.writeFileSync(out, "");
  for (const cell of cells.split(",")) {
    const [shape, K, T, R, reps] = cell.split(":"), k = +K, b = Math.sqrt(R * T), tau = Math.sqrt((1 - R) * T);
    for (let r = 0; r < +reps; r++) {
      const v = []; while (v.length < k) { const z = Z(), q = 0.25 * z * z; if (q > 0.009 && q < 0.6) v.push(q); }
      let x = v.map((_, i) => (shape === "groups" ? i % 2 : Z())); const m = mean(x), sd = Math.sqrt(x.reduce((s, q) => s + (q - m) ** 2, 0) / (k - 1)); x = x.map(q => (q - m) / sd);
      const y = x.map((q, i) => 0.3 + b * q + tau * (shape === "skewed" ? -1 - Math.log(U()) : Z()) + Math.sqrt(v[i]) * Z());
      const p = P.interval(y, v, x), I = Array.from({ length: +B }, () => Array.from({ length: k }, () => Math.floor(U() * k)));
      fs.appendFileSync(out, [shape, K, T, R, p.lo, p.hi, ...boot(y, x, v, I)].join(",") + "\n");
    }
  }
} else {
  const G = {}; arg.flatMap(f => fs.readFileSync(f, "utf8").trim().split(/\r?\n/)).forEach(l => { const p = l.split(","); (G[p.slice(0, 4).join(" ")] ||= []).push(p.map((q, i) => (i ? +q : q))); });
  const M = { page: 4, perc: 6, bca: 8 }, O = [];
  for (const key in G) {
    const g = G[key], o = { cell: key, n: g.length }, R = g[0][3];
    for (const m in M) { const i = M[m], ok = g.filter(r => r[i] === r[i] && r[i + 1] === r[i + 1]); o[m] = { n: ok.length, c: mean(ok.map(r => +(r[i] <= R + 1e-9 && R <= r[i + 1] + 1e-9))), w: mean(ok.map(r => r[i + 1] - r[i])), none: 1 - ok.length / g.length }; }
    const both = g.filter(r => r[8] === r[8]); o.pair = [mean(both.map(r => r[5] - r[4])), mean(both.map(r => r[9] - r[8]))]; O.push(o);
  }
  const s = o => (100 * o.c).toFixed(1) + " (" + o.w.toFixed(2) + ")";
  console.log("| data | k | T | true R² | page: coverage (width) | percentile | BCa | BCa: none % |\n|---|---|---|---|---|---|---|---|");
  O.forEach(o => console.log("| " + o.cell.replace(/ /g, " | ") + " | " + s(o.page) + " | " + s(o.perc) + " | " + s(o.bca) + " | " + (100 * o.bca.none).toFixed(0) + " |"));
  const p = O.filter(o => o.cell.startsWith("normal"));
  if (p.length) {
    const short = m => 100 * mean(p.map(o => Math.max(0, 0.95 - o[m].c))), w = m => mean(p.map(o => o[m].w)), low = m => 100 * Math.min(...p.map(o => o[m].c)), r = { cells: p.length };
    for (const m in M) r[m] = { lowest: low(m), shortfall: short(m), width: w(m), none: 100 * mean(p.map(o => o[m].none)) };
    r.widthVsBca = [mean(p.map(o => o.pair[0])), mean(p.map(o => o.pair[1]))];
    r.met = [r.page.lowest >= 92.5, r.page.shortfall <= r.perc.shortfall + 0.5, r.page.width <= 0.9 * r.perc.width && r.widthVsBca[0] < r.widthVsBca[1]];
    console.log(JSON.stringify(r));
  }
}
