// B5 known-answer check. Protocol: PROTOCOL.md (fixed before the first run). node run.mjs [reps=1000]
// Writes results.json, SUMMARY.md and cases.json (first 100 replicates of each scenario, for IPDfromKM in R).
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const root = new URL('../../../', import.meta.url);
globalThis.window = undefined;
require(new URL('shared/km-guyot-v1.js', root).pathname);
require(new URL('km-reconstructor/km-compare.js', root).pathname);
require(new URL('shared/km-total-events-calibrate.js', root).pathname);
const G = globalThis.AlmKmGuyot, C = globalThis.AlmKmCompare, K = globalThis.AlmKmCalibrate;
const REPS = +(process.argv[2] || 1000), EXPORT_N = 100, T = 36, GRIDSTEP = 0.5;
const rng = (seed) => { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const normal = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const weib = (r, shape, scale) => scale * Math.pow(-Math.log(1 - r()), 1 / shape);
const scaleOf = (median, shape) => median / Math.pow(Math.LN2, 1 / shape);
const SC = [
  ['S1 reference', 200, 24, 0.7, 'none', 1, 0, 6, false],
  ['S2 small trial', 30, 24, 0.7, 'none', 1, 0, 6, false],
  ['S3 few events', 100, 120, 0.7, 'none', 1, 0, 6, false],
  ['S4 sparse at-risk', 200, 24, 0.7, 'none', 1, 0, 12, false],
  ['S5 start N only', 200, 24, 0.7, 'none', 1, 0, 0, false],
  ['S5t start N + total', 200, 24, 0.7, 'none', 1, 0, 0, true],
  ['S6 noisy reading', 200, 24, 0.7, 'none', 1, 0.01, 6, false],
  ['S7 coarse reading', 200, 24, 0.7, 'none', 3, 0, 6, false],
  ['S8 heavy early dropout', 200, 24, 0.7, 'drop', 1, 0, 6, false],
  ['S9 crossing hazards', 200, 24, 'nonph', 'none', 1, 0, 6, false],
  ['S10 small sparse few events', 40, 120, 0.7, 'none', 1, 0, 12, false],
].map(([id, n, med, hr, drop, step, sd, nar, tot]) => ({ id, n, med, hr, drop, step, sd, nar, tot }));
function simArm(r, n, shape, scale, drop) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const e = weib(r, shape, scale), c = Math.min(T, drop === 'drop' && r() < 0.4 ? -8 * Math.log(1 - r()) : Infinity);
    out.push(e <= c ? { time: e, event: 1 } : { time: c, event: 0 });
  }
  return out;
}
function km(ipd) {
  const s = ipd.slice().sort((a, b) => a.time - b.time); let atRisk = s.length, cur = 1; const out = [{ t: 0, s: 1 }];
  for (let i = 0; i < s.length;) { let j = i, d = 0; while (j < s.length && s[j].time === s[i].time) { d += s[j].event; j++; } if (d) { cur *= (atRisk - d) / atRisk; out.push({ t: s[i].time, s: cur }); } atRisk -= j - i; i = j; }
  return out;
}
const surv = (c, t) => { let s = 1; for (const p of c) { if (p.t <= t) s = p.s; else break; } return s; };
const grid = []; for (let t = 0; t <= T + 1e-9; t += GRIDSTEP) grid.push(t);
const atRisk = (ipd, t) => ipd.filter(x => x.time >= t).length;
const nEv = (ipd) => ipd.reduce((a, x) => a + x.event, 0);
function reconstruct(pts, ipd, sc, mode) {
  const risk = []; if (sc.nar) { for (let t = 0; t <= T; t += sc.nar) risk.push({ t, n: atRisk(ipd, t) }); } else risk.push({ t: 0, n: ipd.length });
  try {
    const res = mode === 'cal' ? K.reconstructCalibrated(pts, risk, nEv(ipd), 1) : G.reconstruct(pts, risk, sc.tot ? nEv(ipd) : NaN, 1);
    return res.ipd && res.ipd.length ? res.ipd : null;
  } catch (e) { return null; }
}
const stats = (a) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))]; return { n: a.length, mean: a.reduce((x, y) => x + y, 0) / a.length, p95: q(0.95), max: s[s.length - 1] }; };
const results = [], cases = {};
SC.forEach((sc, k) => {
  const modes = sc.tot ? ['plain', 'cal'] : ['plain']; cases[sc.id] = [];
  for (const mode of modes) {
    const r = rng(5000 + k * 7919), acc = { rmse: [], mae: [], maxae: [], logHRerr: [], logHRabs: [], medAbs: [], evSigned: [], evAbs: [] }; let fail = 0, medMismatch = 0, medBoth = 0;
    for (let rep = 0; rep < REPS; rep++) {
      const med1 = sc.hr === 'nonph' ? 24 : sc.med, shape1 = sc.hr === 'nonph' ? 1.5 : 1;
      const a0 = simArm(r, sc.n, shape1, scaleOf(med1, shape1), sc.drop);
      const a1 = sc.hr === 'nonph' ? simArm(r, sc.n, 0.8, scaleOf(30, 0.8), sc.drop) : simArm(r, sc.n, 1, scaleOf(sc.med, 1) * Math.pow(sc.hr, -1), sc.drop);
      const tk = [km(a0), km(a1)], arms = [a0, a1];
      const pts = tk.map(c => { const p = [{ t: 0, s: 1 }]; for (let t = sc.step; t <= T + 1e-9; t += sc.step) p.push({ t, s: +Math.max(0, Math.min(1, surv(c, t) + (sc.sd ? sc.sd * normal(r) : 0))).toFixed(4) }); return p; });
      if (mode === 'plain' && rep < EXPORT_N) cases[sc.id].push({ rep, tot: sc.tot ? [nEv(a0), nEv(a1)] : null, pts, risk: arms.map(a => { const o = []; if (sc.nar) for (let t = 0; t <= T; t += sc.nar) o.push({ t, n: atRisk(a, t) }); else o.push({ t: 0, n: a.length }); return o; }), truth: { km: tk.map(c => grid.map(t => surv(c, t))), logHR: C.compare(a0, a1).cox.beta, median: tk.map(c => G.medianKM(c)), events: [nEv(a0), nEv(a1)] } });
      const rec = arms.map((a, i) => reconstruct(pts[i], a, sc, mode));
      if (!rec[0] || !rec[1]) { fail++; continue; }
      const rk = rec.map(km);
      for (let i = 0; i < 2; i++) {
        let se = 0, ab = 0, mx = 0; for (const t of grid) { const d = surv(rk[i], t) - surv(tk[i], t); se += d * d; ab += Math.abs(d); mx = Math.max(mx, Math.abs(d)); }
        acc.rmse.push(Math.sqrt(se / grid.length)); acc.mae.push(ab / grid.length); acc.maxae.push(mx);
        const ev = nEv(rec[i]) - nEv(arms[i]); acc.evSigned.push(ev); acc.evAbs.push(Math.abs(ev));
        const mt = G.medianKM(tk[i]), mr = G.medianKM(rk[i]);
        if (Number.isFinite(mt) && Number.isFinite(mr)) { acc.medAbs.push(Math.abs(mr - mt)); medBoth++; } else if (Number.isFinite(mt) !== Number.isFinite(mr)) medMismatch++;
      }
      const tc = C.compare(a0, a1).cox, rc = C.compare(rec[0], rec[1]).cox;
      if (tc.estimable && rc.estimable) { acc.logHRerr.push(rc.beta - tc.beta); acc.logHRabs.push(Math.abs(rc.beta - tc.beta)); } else fail++;
    }
    results.push({ scenario: sc.id, method: mode === 'cal' ? 'page option: match reported total' : 'plain IPDfromKM semantics', reps: REPS, failures: fail,
      survRMSE: stats(acc.rmse), survMAE: stats(acc.mae), survMaxAE: stats(acc.maxae), logHRerr: stats(acc.logHRerr), logHRabs: stats(acc.logHRabs),
      medianAbs: stats(acc.medAbs), medianMismatch: medMismatch, medianBoth: medBoth, eventsSigned: stats(acc.evSigned), eventsAbs: stats(acc.evAbs) });
  }
});
fs.writeFileSync(new URL('results.json', import.meta.url), JSON.stringify({ reps: REPS, results }, null, 1));
fs.writeFileSync(new URL('cases.json', import.meta.url), JSON.stringify({ T, grid, step: GRIDSTEP, cases }));
const f = (x, d = 3) => x == null ? '—' : x.toFixed(d);
let md = `# B5 known-answer check: results (${REPS} replicates per scenario)\n\nProtocol: PROTOCOL.md, fixed before this run. Truth = the simulated patients. Errors are reconstruction minus truth.\n\n| scenario | method | failures | survival RMSE | MAE | MaxAE mean (95th; largest) | log HR bias | log HR mean abs (95th) | median abs err, mo (mismatch) | events signed / abs |\n|---|---|---|---|---|---|---|---|---|---|\n`;
for (const x of results) md += `| ${x.scenario} | ${x.method} | ${x.failures} | ${f(x.survRMSE?.mean)} | ${f(x.survMAE?.mean)} | ${f(x.survMaxAE?.mean)} (${f(x.survMaxAE?.p95)}; ${f(x.survMaxAE?.max)}) | ${f(x.logHRerr?.mean)} | ${f(x.logHRabs?.mean)} (${f(x.logHRabs?.p95)}) | ${f(x.medianAbs?.mean, 2)} (${x.medianMismatch}/${x.medianBoth + x.medianMismatch}) | ${f(x.eventsSigned?.mean, 1)} / ${f(x.eventsAbs?.mean, 1)} |\n`;
md += `\nLargest single curve error over all scenarios and replicates: ${f(Math.max(...results.map(x => x.survMaxAE.max)))}.\n`;
fs.writeFileSync(new URL('SUMMARY.md', import.meta.url), md); console.log(md);
