// node simulate.cjs coverage [reps=1000] [out] | node simulate.cjs width [reps=100] [out]   -- fixed in PREREG.md
"use strict";
const fs = require("fs"), path = require("path"), C = require("../../surrogate-validation/r2-calibrated.js");
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function trials(sc, k, R) {   // true effects bivariate normal, log effect sizes; two standard normals per draw line below
  const N = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
  const sdS = 0.22, sdF = 0.15, b = Math.sqrt(sc.r2) * sdF / sdS, res = sdF * Math.sqrt(1 - sc.r2), y = [], f = [], se = [];
  for (let i = 0; i < k; i++) {
    const m = Math.max(30, Math.round(sc.ev * Math.exp(0.5 * N()))), sF = 2 / Math.sqrt(m), sS = 2 / Math.sqrt(1.4 * m);
    const s = 0.27 + sdS * N(), u = res * N(), t = 0.17 + b * (s - 0.27) + u, e1 = N(), e2 = 0.5 * e1 + Math.sqrt(0.75) * N();
    y.push(s + sS * e1); f.push(t + sF * e2); se.push(sF);
  }
  return { y, f, se };
}
const CHI = 3.841458820694124, Z = 1.959963984540054;
function data(k, r2, ev, R) { const t = trials({ r2, ev, h: "" }, k, R); return t.y.map((s, i) => ({ s, f: t.f[i], seF: t.se[i], seS: t.se[i] / Math.sqrt(1.4), rho: 0.5, n: Math.round(4 / t.se[i] ** 2) })); }
function trialLevelMA(p) {   // Surrogate::TrialLevelMA(Alpha.Vector = s, Beta.Vector = f, N.Vector = n)$Trial.R2
  let w = 0, a = 0, b = 0; p.forEach(q => { w += q.n; a += q.n * q.s; b += q.n * q.f; }); a /= w; b /= w;
  let ss = 0, ff = 0, sf = 0; p.forEach(q => { ss += q.n * (q.s - a) ** 2; ff += q.n * (q.f - b) ** 2; sf += q.n * (q.s - a) * (q.f - b); });
  const r2 = sf * sf / ss / ff, sd = Math.sqrt(4 * r2 * (1 - r2) ** 2 / (p.length - 3)); return [r2, Math.max(0, r2 - Z * sd), Math.min(1, r2 + Z * sd)];
}
module.exports = { rng, data, trialLevelMA };
if (require.main === module) {
  const mode = process.argv[2], reps = +process.argv[3], out = path.resolve(process.argv[4] || path.join(__dirname, mode + ".json")), res = [];
  const med = a => a.sort((x, y) => x - y)[Math.floor(a.length / 2)];
  let si = 0;
  if (mode === "coverage") for (const k of [5, 8, 12, 20]) for (const r2 of [0, 0.3, 0.6, 0.9]) for (const ev of [350, 120]) {
    const R = rng(7700 + 13 * si++), rho = Math.sqrt(r2), h = { calibrated: 0, profile: 0, surrogate: 0 }; let failed = 0;
    for (let r = 0; r < (reps || 1000); r++) {
      const p = data(k, r2, ev, R), D = C._prep(p), m = C._moments(D), hat = C._overall(D, m, [], true), q = C._pvalue(D, rho, hat.f, C._draws(99, k, 1e6 * si + r), 99);
      if (!q) { failed++; continue; }
      if (q.p > 0.05) h.calibrated++; if (q.T <= CHI) h.profile++; const s = trialLevelMA(p); if (s[1] <= r2 && r2 <= s[2]) h.surrogate++;
    }
    const n = (reps || 1000) - failed; res.push({ k, r2, ev, n, failed, coverage: { calibrated: h.calibrated / n, profile: h.profile / n, surrogate: h.surrogate / n } });
    fs.writeFileSync(out, JSON.stringify(res, null, 1)); console.log(k, r2, ev, JSON.stringify(res[res.length - 1].coverage), failed);
  }
  if (mode === "width") for (const k of [8, 20]) for (const r2 of [0.3, 0.9]) {
    const R = rng(9900 + si++), w = { calibrated: [], profile: [], surrogate: [] };
    for (let r = 0; r < (reps || 100); r++) {
      const p = data(k, r2, 350, R), D = C._prep(p), m = C._moments(D), hat = C._overall(D, m, [], true), Zs = C._draws(99, k, 5e6 + r), a = [], b = [];
      for (let g = -20; g <= 20; g++) { const q = C._pvalue(D, g / 20, hat.f, Zs, 99); if (q.p > 0.05) a.push(g / 20); if (q.T <= CHI) b.push(g / 20); }
      const wd = v => v.length ? Math.max(v[0] ** 2, v[v.length - 1] ** 2) - (v[0] <= 0 && v[v.length - 1] >= 0 ? 0 : Math.min(v[0] ** 2, v[v.length - 1] ** 2)) : 0;
      w.calibrated.push(wd(a)); w.profile.push(wd(b)); const s = trialLevelMA(p); w.surrogate.push(s[2] - s[1]);
    }
    res.push({ k, r2, ev: 350, reps: w.profile.length, medianWidth: { calibrated: med(w.calibrated), profile: med(w.profile), surrogate: med(w.surrogate) } });
    fs.writeFileSync(out, JSON.stringify(res, null, 1)); console.log(JSON.stringify(res[res.length - 1]));
  }
}
