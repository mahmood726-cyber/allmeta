"use strict";
// Dumps GRIM/GRIMMER cells (same generators/seeds as benchmark.cjs) for comparison with R scrutiny. Usage: node scrutiny-dump.cjs <out.csv>
// Writes results.json next to this file. Fixed seeds; no network.
const fs = require("node:fs"), path = require("node:path");
const T = require("../../shared/trust-checks.js");
const DC = require("../../shared/data-checks.js");
const CD = require("../../shared/canonical-datasets.js");
const N = 500, CLEAN = 2000;

function prng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function normal(r) { let u = 0; while (u === 0) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }
const pct = (x, n) => Math.round(1000 * x / n) / 10;
const rate = (x, n) => ({ x, n, pct: pct(x, n) });

// ---- clean simulated integer-scale trial ----
function makeTrial(r, o) {
  o = o || {};
  const hi = [10, 27, 40, 100][Math.floor(r() * 4)], lo = 0;
  const n1 = Math.round(Math.exp(Math.log(o.nLo || 6) + r() * (Math.log(o.nHi || 400) - Math.log(o.nLo || 6)))), n0 = Math.max(8, Math.round(n1 * (0.85 + 0.3 * r())));
  const sd = hi * (0.12 + 0.13 * r()), mu0 = hi * (0.3 + 0.4 * r()), d = o.d !== undefined ? o.d : 0.3 + 0.25 * normal(r);
  const draw = (n, mu) => { const x = []; for (let i = 0; i < n; i++) x.push(Math.min(hi, Math.max(lo, Math.round(mu + sd * normal(r))))); return x; };
  const stat = (x) => { const n = x.length, m = x.reduce((a, b) => a + b, 0) / n, v = x.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1); return { n, m, sd: Math.sqrt(v), S: x.reduce((a, b) => a + b, 0) }; };
  const a = stat(draw(n1, mu0 + d * sd)), b = stat(draw(n0, mu0));
  const dM = r() < 0.5 ? 1 : 2, dS = r() < 0.5 ? 1 : 2;
  const md = a.m - b.m, se = Math.sqrt(a.sd ** 2 / a.n + b.sd ** 2 / b.n);
  const df = se ** 4 / ((a.sd ** 2 / a.n) ** 2 / (a.n - 1) + (b.sd ** 2 / b.n) ** 2 / (b.n - 1)), tc = T.tCrit(df);
  const t = { lo, hi, dM, dS, a, b, md, se, tc, d, eff: md / ((a.sd + b.sd) / 2) };
  t.row = build(t, {});
  return t;
}
function build(t, ov) {
  const f = (v, d) => v.toFixed(d), p = (s) => +s;
  const m1 = ov.m1 !== undefined ? ov.m1 : f(t.a.m, t.dM), m0 = f(t.b.m, t.dM), s1 = ov.sd1 !== undefined ? ov.sd1 : f(t.a.sd, t.dS), s0 = ov.sd0 !== undefined ? ov.sd0 : f(t.b.sd, t.dS);
  const est = ov.est !== undefined ? ov.est : f(t.md, 2), lo = ov.lo !== undefined ? ov.lo : f(t.md - t.tc * t.se, 2), hi = ov.hi !== undefined ? ov.hi : f(t.md + t.tc * t.se, 2);
  return { m1: p(m1), m1Raw: m1, sd1: p(s1), sd1Raw: s1, n1: ov.n1 !== undefined ? ov.n1 : t.a.n, m0: p(m0), m0Raw: m0, sd0: p(s0), sd0Raw: s0, n0: t.b.n, est: p(est), estRaw: est, lo: p(lo), loRaw: lo, hi: p(hi), hiRaw: hi };
}
const codes = (rows, o) => new Set(T.check([rows], o).map((x) => x.code));
const opt = (t, x) => Object.assign({ lo: t.lo, hi: t.hi }, x || {});
const R = {};

const out = [];
const add = (set, m, sd, n, dM, dS, items, lo, hi, truth) => {
  const g = T.grim(+m, n, dM, { items, lo, hi }); // bounds-aware
  const g0 = T.grim(+m, n, dM, { items });         // unbounded (what scrutiny does)
  let gr = "", gr0 = "";
  if (sd !== "") { gr = T.grimmer(+m, +sd, n, dM, dS, { lo, hi }).consistent ? 1 : 0; gr0 = T.grimmer(+m, +sd, n, dM, dS, {}).consistent ? 1 : 0; }
  out.push([set, m, sd, n, dM, dS, items, lo === undefined ? "" : lo, hi === undefined ? "" : hi, g.consistent ? 1 : 0, g0.consistent ? 1 : 0, gr, gr0, truth === undefined ? "" : truth].join(","));
};
// exhaustive GRIM grid, no scale bounds
for (const d of [1, 2]) for (let n = 1; n <= 80; n++) for (let k = 0; k <= 10 * 10 ** d; k++) add("grimgrid", (k / 10 ** d).toFixed(d), "", n, d, 0, 1);
// multi-item (4 items, 1-7)
for (let n = 1; n <= 30; n++) for (let k = 100; k <= 700; k++) add("grimmulti", (k / 100).toFixed(2), "", n, 2, 0, 4, 1, 7);
// planted mean typos (seed 202 as benchmark)
{ const r = prng(202);
  for (let i = 0; i < N; i++) { const t = makeTrial(r), unit = 10 ** -t.dM, k = (1 + Math.floor(r() * 3)) * (r() < 0.5 ? -1 : 1);
    const wrong = Math.min(t.hi, Math.max(0, t.a.m + k * unit)).toFixed(t.dM); add("grimplant", wrong, t.a.sd.toFixed(t.dS), t.a.n, t.dM, t.dS, 1, t.lo, t.hi); } }
// clean arms (seed 101)
{ const r = prng(101);
  for (let i = 0; i < CLEAN; i++) { const t = makeTrial(r); for (const a of [t.a, t.b]) add("clean", a.m.toFixed(t.dM), a.sd.toFixed(t.dS), a.n, t.dM, t.dS, 1, t.lo, t.hi, 1); } }
// planted SD typos (seed 303)
{ const r = prng(303);
  for (let i = 0; i < N; i++) { const t = makeTrial(r), unit = 10 ** -t.dS, k = (1 + Math.floor(r() * 3)) * (r() < 0.5 ? -1 : 1), wrong = Math.max(unit, t.a.sd + k * unit).toFixed(t.dS); add("sdplant", t.a.m.toFixed(t.dM), wrong, t.a.n, t.dM, t.dS, 1, t.lo, t.hi); } }
// small-n exhaustive truth (as benchmark: scale 0-10, n 3..6, 1 dp mean, 2 dp SD)
{ const att = {}; for (let n = 3; n <= 6; n++) { const o = []; (function rec(i, min, v) { if (i === n) { const s = v.reduce((a, b) => a + b, 0), m = s / n; o.push([m, Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1))]); return; } for (let x = min; x <= 10; x++) { v.push(x); rec(i + 1, x, v); v.pop(); } })(0, 0, []); att[n] = o; }
  const rr = prng(304);
  for (let i = 0; i < 3000; i++) { const n = 3 + Math.floor(rr() * 4), [m, s] = att[n][Math.floor(rr() * att[n].length)], k = Math.floor(rr() * 7) - 3;
    const mr = +m.toFixed(1), sr = +Math.max(0.01, s + k * 0.01).toFixed(2), possible = att[n].some(([mm, ss]) => Math.abs(mm - mr) <= 0.05 + 1e-9 && Math.abs(ss - sr) <= 0.005 + 1e-9);
    add("smalln", mr.toFixed(1), sr.toFixed(2), n, 1, 2, 1, 0, 10, possible ? 1 : 0); } }
// random integer data n 5..60 on 0-10, 1-2 dp, SD perturbed by -3..+3 last digits (no brute-force truth; page vs R only)
{ const rr = prng(305);
  for (let i = 0; i < 6000; i++) { const n = 5 + Math.floor(rr() * 56), x = []; for (let j = 0; j < n; j++) x.push(Math.min(10, Math.max(0, Math.round(5 + 2.5 * normal(rr)))));
    const m = x.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(x.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1)), dM = rr() < 0.5 ? 1 : 2, dS = rr() < 0.5 ? 1 : 2, k = Math.floor(rr() * 7) - 3;
    add("randn", m.toFixed(dM), Math.max(10 ** -dS, sd + k * 10 ** -dS).toFixed(dS), n, dM, dS, 1, 0, 10); } }
fs.writeFileSync(process.argv[2] || path.join(__dirname, "scrutiny-cells.csv"), "set,mean,sd,n,dM,dS,items,lo,hi,page_grim_bounded,page_grim,page_grimmer_bounded,page_grimmer,truth\n" + out.join("\n") + "\n");
console.log("cells", out.length);
