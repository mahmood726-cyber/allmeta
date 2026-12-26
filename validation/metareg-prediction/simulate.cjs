// node simulate.cjs run <out.csv> <seed> <cells>   cells: shape:k:tau2:x0:reps joined by commas
// node simulate.cjs table <csv...>                 tables and the rule of PROTOCOL.md
// node simulate.cjs one <sets.json>                metafor formulas for given data (check.R)
"use strict";
const fs = require("fs"), path = require("path"), root = path.join(__dirname, "../../shared/");
const P = require(root + "metareg-prediction.js"), D = require(root + "rate-glmm.js")._dist, NEW = 20;
const [, , mode, ...arg] = process.argv, mean = a => a.reduce((s, x) => s + x, 0) / a.length;
function fit(y, x, v, t, x0) {
  let w = 0, mx = 0, my = 0, sx = 0, sy = 0, Q = 0, l = 0; const n = y.length;
  for (let i = 0; i < n; i++) { const q = 1 / (v[i] + t); w += q; mx += q * x[i]; my += q * y[i]; l -= Math.log(q); } mx /= w; my /= w;
  for (let i = 0; i < n; i++) { const q = 1 / (v[i] + t); sx += q * (x[i] - mx) ** 2; sy += q * (x[i] - mx) * (y[i] - my); }
  const b = sy / sx; for (let i = 0; i < n; i++) Q += (y[i] - my - b * (x[i] - mx)) ** 2 / (v[i] + t);
  return { m: my + b * (x0 - mx), V: 1 / w + (x0 - mx) ** 2 / sx, Q, ll: -0.5 * (l + Math.log(w) + Math.log(sx) + Q) };
}
function reml(y, x, v) { // maximum over tau^2 >= 0: grid on the log scale, then golden section
  const f = e => fit(y, x, v, 10 ** e, 0).ll; let best = fit(y, x, v, 0, 0).ll, at = null;
  for (let e = -6; e <= 2; e += 0.2) { const g = f(e); if (g > best) { best = g; at = e; } }
  if (at === null) return 0; let lo = at - 0.2, hi = at + 0.2; const g = 0.6180339887498949;
  for (let i = 0; i < 40; i++) { const p = hi - g * (hi - lo), q = lo + g * (hi - lo); f(p) > f(q) ? hi = q : lo = p; } return 10 ** ((lo + hi) / 2);
}
function pm(y, x, v) { const df = y.length - 2, Q = t => fit(y, x, v, t, 0).Q; if (Q(0) <= df) return 0; let lo = 0, hi = 1; while (Q(hi) > df) hi *= 2; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; Q(m) > df ? lo = m : hi = m; } return (lo + hi) / 2; }
// metafor::predict after rma(REML): test = "knha" with t(k-2); the same with predtype = "riley", t(k-3); default test, normal.
// Then the interval the page had: Paule-Mandel tau^2, Knapp-Hartung factor floored at 1, t(k-2).
function plugin(y, x, v, x0) {
  const k = y.length, t = reml(y, x, v), f = fit(y, x, v, t, x0), s = f.Q / (k - 2), tp = pm(y, x, v), g = fit(y, x, v, tp, x0);
  const h = (f, r, z) => [f.m - z * Math.sqrt(r), f.m + z * Math.sqrt(r)];
  return [h(f, t + s * f.V, D.qt(0.975, k - 2)), h(f, t + s * f.V, D.qt(0.975, k - 3)), h(f, t + f.V, D.qnorm(0.975)), h(g, tp + Math.max(1, g.Q / (k - 2)) * g.V, D.qt(0.975, k - 2))];
}
const M = ["page", "knha", "riley", "z", "old"];
if (mode === "one") console.log(JSON.parse(fs.readFileSync(arg[0], "utf8")).map(s => [...plugin(s.y, s.x, s.v, s.x0).slice(0, 3).flat()].join(" ")).join("\n"));
else if (mode === "run") {
  const [out, seed, cells] = arg; let a = (+seed * 1000003) >>> 0;
  const U = () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return (((t ^ (t >>> 14)) >>> 0) + 0.5) / 4294967296; };
  const Z = () => Math.sqrt(-2 * Math.log(U())) * Math.cos(2 * Math.PI * U()), E = { normal: Z, skewed: () => -1 - Math.log(U()), groups: () => (U() < 0.5 ? -1 : 1) }, L = [];
  for (const cell of cells.split(",")) {
    const [shape, K, T, X0, reps] = cell.split(":"), k = +K, tau = Math.sqrt(+T), u = E[shape];
    for (let r = 0; r < +reps; r++) {
      const v = []; while (v.length < k) { const z = Z(), q = 0.25 * z * z; if (q > 0.009 && q < 0.6) v.push(q); }
      const x = v.map(Z), y = x.map((q, i) => 0.3 + 0.3 * q + tau * u() + Math.sqrt(v[i]) * Z()), p = P.interval(y, v, x, +X0), I = [[p.lo, p.hi], ...plugin(y, x, v, +X0)];
      const th = Array.from({ length: NEW }, () => 0.3 + 0.3 * X0 + tau * u());
      L.push([shape, K, T, X0, ...I.flatMap(([lo, hi]) => [mean(th.map(q => +(lo <= q && q <= hi))), hi - lo, hi - lo + 40 * mean(th.map(q => Math.max(0, lo - q, q - hi)))].map(q => +q.toPrecision(7)))].join(","));
    }
  }
  fs.writeFileSync(out, L.join("\n") + "\n");
} else {
  const G = {}; arg.flatMap(f => fs.readFileSync(f, "utf8").trim().split(/\r?\n/)).forEach(l => { const p = l.split(","); (G[p.slice(0, 4).join(" ")] ||= []).push(p.slice(4).map(Number)); });
  const O = Object.entries(G).map(([cell, g]) => { const o = { cell }; M.forEach((m, j) => { const c = g.map(r => r[3 * j]), a = mean(c); o[m] = { c: a, se: Math.sqrt(mean(c.map(q => (q - a) ** 2)) / c.length), w: mean(g.map(r => r[3 * j + 1])), s: mean(g.map(r => r[3 * j + 2])) }; }); return o; });
  console.log("coverage % (mean width; interval score, lower is better)\n| effects | k | τ² | x₀ | page | metafor knha | metafor riley | metafor default | page before |\n|---|---|---|---|---|---|---|---|---|");
  O.forEach(o => console.log("| " + o.cell.replace(/ /g, " | ") + " | " + M.map(m => `${(100 * o[m].c).toFixed(1)} (${o[m].w.toFixed(2)}; ${o[m].s.toFixed(2)})`).join(" | ") + " |"));
  const p = O.filter(o => /^normal/.test(o.cell) && !/^normal \d+ 0 /.test(o.cell));
  if (p.length) {
    const r = {}; M.forEach(m => { const lowcells = p.filter(o => o[m].c < 0.95); r[m] = { lowest: 100 * Math.min(...p.map(o => o[m].c)), highest: 100 * Math.max(...p.map(o => o[m].c)), shortfall: 100 * mean(p.map(o => Math.max(0, 0.95 - o[m].c))), se: 100 * Math.sqrt(lowcells.reduce((s, o) => s + o[m].se ** 2, 0)) / p.length, width: mean(p.map(o => o[m].w)), score: mean(p.map(o => o[m].s)) }; });
    const best = ["knha", "riley", "z"].reduce((a, b) => (r[a].shortfall <= r[b].shortfall ? a : b));
    console.log(JSON.stringify(r, (k, q) => (typeof q === "number" ? +q.toFixed(3) : q)));
    const ratio = m => Math.exp(mean(p.map(o => Math.log(o.page.s / o[m].s))));
    console.log("cells", p.length, "| best metafor by shortfall:", best, "| score ratio to knha, riley, default, before:", ["knha", "riley", "z", "old"].map(m => ratio(m).toFixed(3)).join(" "));
    console.log("rule met:", Math.min(...p.map(o => o.page.c + 2 * o.page.se)) >= 0.93, r[best].shortfall - r.page.shortfall > 3 * Math.hypot(r.page.se, r[best].se), ratio("knha") <= 1.02 && ratio("riley") <= 1.02);
  }
}
