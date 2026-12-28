// Interval of orchaRd::r2_ml(model, boot) for a one-moderator model: simulate from the fitted model, refit by REML,
// R2 = var(fitted) / (var(fitted) + tau2), 2.5% and 97.5% quantiles (R's type 7). Checked against metafor by check-parametric.R.
// node parametric.cjs run <out.csv> <seed> <B of simulate.cjs> <cells> <resamples>   same data sets as simulate.cjs
// node parametric.cjs table <page csv,...> <parametric csv,...>
// node parametric.cjs check <sets.json>
"use strict";
const fs = require("fs"), path = require("path"), { reml } = require("./bootstrap.cjs"), P = require(path.join(__dirname, "../../shared/r2-interval.js"));
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
function fit(y, x, v) {
  const t = reml(y, x, v, true); let w = 0, mx = 0, my = 0, sxx = 0, sxy = 0;
  x.forEach((q, i) => { const g = 1 / (v[i] + t); w += g; mx += g * q; my += g * y[i]; }); mx /= w; my /= w;
  x.forEach((q, i) => { const g = 1 / (v[i] + t); sxx += g * (q - mx) ** 2; sxy += g * (q - mx) * (y[i] - my); });
  const b = sxy / sxx, m = mean(x), s2 = x.reduce((s, q) => s + (q - m) ** 2, 0) / (x.length - 1), f = b * b * s2;
  return { t, b, a: my - b * mx, r2: f / (f + t) };
}
const q7 = (s, p) => { const h = (s.length - 1) * p, i = Math.floor(h); return s[i] + (h - i) * ((s[i + 1] ?? s[i]) - s[i]); };
const interval = r => { const s = r.slice().sort((p, q) => p - q); return [q7(s, 0.025), q7(s, 0.975)]; };
const rng = seed => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return (((t ^ (t >>> 14)) >>> 0) + 0.5) / 4294967296; }; };
const [, , mode, ...arg] = process.argv;
if (mode === "run") {
  const [out, seed, B, cells, M] = arg, U = rng(+seed * 1000003), U2 = rng(+seed * 7919 + 17);
  const nz = u => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u()), Z = () => nz(U);
  fs.writeFileSync(out, "");
  for (const cell of cells.split(",")) {
    const [shape, K, T, R, reps] = cell.split(":"), k = +K, b = Math.sqrt(R * T), tau = Math.sqrt((1 - R) * T);
    for (let r = 0; r < +reps; r++) {
      const v = []; while (v.length < k) { const z = Z(), q = 0.25 * z * z; if (q > 0.009 && q < 0.6) v.push(q); }
      let x = v.map((_, i) => (shape === "groups" ? i % 2 : Z())); const m = mean(x), sd = Math.sqrt(x.reduce((s, q) => s + (q - m) ** 2, 0) / (k - 1)); x = x.map(q => (q - m) / sd);
      const y = x.map((q, i) => 0.3 + b * q + tau * (shape === "skewed" ? -1 - Math.log(U()) : Z()) + Math.sqrt(v[i]) * Z());
      for (let j = 0; j < +B * k; j++) U(); // the resampling draws of simulate.cjs, so that the next data set is the same
      const f = fit(y, x, v), z = [];
      for (let j = 0; j < +M; j++) z.push(fit(x.map((q, i) => f.a + f.b * q + Math.sqrt(v[i] + f.t) * nz(U2)), x, v).r2);
      fs.appendFileSync(out, [shape, K, T, R, P.interval(y, v, x).lo, ...interval(z)].join(",") + "\n");
    }
  }
} else if (mode === "check") {
  JSON.parse(fs.readFileSync(arg[0], "utf8")).forEach(s => console.log([fit(s.y, s.x, s.v).r2, ...interval(s.Y.map(y => fit(y, s.x, s.v).r2))].join(" ")));
} else if (mode === "table") {
  const read = l => { const G = {}; l.split(",").flatMap(f => fs.readFileSync(f, "utf8").trim().split(/\r?\n/)).forEach(s => { const p = s.split(","); (G[p.slice(0, 4).join(" ")] ||= []).push(p.map(Number)); }); return G; };
  const A = read(arg[0]), B = read(arg[1]), O = [], S = (g, i, R) => ({ c: mean(g.map(r => +(r[i] <= R + 1e-9 && R <= r[i + 1] + 1e-9))), w: mean(g.map(r => r[i + 1] - r[i])) });
  console.log("| data | k | T | true R² | page: coverage (width) | orchaRd method |\n|---|---|---|---|---|---|");
  for (const key in B) {
    const R = B[key][0][3], a = S(A[key], 4, R), b = S(B[key], 5, R); if (A[key].length !== B[key].length || A[key].some((q, i) => Math.abs(q[4] - B[key][i][4]) > 1e-9)) throw new Error("not the same data sets: " + key);
    O.push({ key, R, a, b }); const s = o => (100 * o.c).toFixed(1) + " (" + o.w.toFixed(2) + ")"; console.log("| " + key.replace(/ /g, " | ") + " | " + s(a) + " | " + s(b) + " |");
  }
  const sum = (l, m) => ({ lowest: 100 * Math.min(...l.map(o => o[m].c)), shortfall: 100 * mean(l.map(o => Math.max(0, 0.95 - o[m].c))), width: mean(l.map(o => o[m].w)) });
  const p = O.filter(o => o.key.startsWith("normal")), q = p.filter(o => o.R > 0);
  console.log(JSON.stringify({ all: { cells: p.length, page: sum(p, "a"), orchaRd: sum(p, "b") }, trueR2above0: { cells: q.length, page: sum(q, "a"), orchaRd: sum(q, "b") } }));
}
