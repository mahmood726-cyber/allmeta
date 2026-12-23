// B9 beyond-R: seeded simulation for shared/benford-extra.js.  node validation/b9-benford-extra/simulate.cjs
// Writes validation/b9-benford-extra/results.json. R (BenfordTests) is NOT run.
"use strict";
const fs = require("fs"), path = require("path");
const X = require("../../shared/benford-extra.js");
const B1 = require("../../shared/benford-v1.js");
const rng = X.mulberry32(20261222);
const U = () => rng();
const norm = () => Math.sqrt(-2 * Math.log(1 - U())) * Math.cos(2 * Math.PI * U());
const cum = p => { let s = 0; return p.map(x => (s += x)); };
function counts(n, cm) { const c = new Array(cm.length).fill(0); for (let t = 0; t < n; t++) { const u = U(); let j = 0; while (j < cm.length - 1 && u >= cm[j]) j++; c[j]++; } return c; }
const P1 = X.BENFORD_FIRST, P2 = X.BENFORD_SECOND, PU = new Array(10).fill(0.1);
const out = { seed: 20261222, typeI: {}, exactSize: {}, calibration: [], calibCheck: [], power: {}, falseAlarm: {}, gate: {} };
const rate = (a, R) => +(a / R).toFixed(4);
function legacyFlag(c) { const n = c.reduce((a, b) => a + b, 0); const mad = X.madStat(c, P1); return { mad: mad >= 0.015, chi: X.asymptoticP(c, P1) < 0.05, page: mad >= 0.015 || X.asymptoticP(c, P1) < 0.05 }; }

// 1. exact size of nominal-5% asymptotic test and of the exact test, by full enumeration
function enumerate(n, k, p) { const lf = [0]; for (let i = 1; i <= n; i++) lf.push(lf[i - 1] + Math.log(i)); const lp = p.map(Math.log), rows = [];
  (function rec(cell, rem, c, lg) { if (cell === k - 1) { c[cell] = rem; rows.push([X.chiSq(c, p), Math.exp(lf[n] + lg + rem * lp[cell] - lf[rem])]); return; }
    for (let j = 0; j <= rem; j++) { c[cell] = j; rec(cell + 1, rem - j, c, lg + j * lp[cell] - lf[j]); } })(0, n, new Array(k).fill(0), 0); return rows; }
const crit8 = X.chi2Crit(0.05, 8);
[8, 10, 12, 15, 20].forEach(n => {
  const rows = enumerate(n, 9, P1).sort((a, b) => b[0] - a[0]); let asym = 0, sizeExact = 0, run = 0, i = 0;
  rows.forEach(r => { if (r[0] >= crit8) asym += r[1]; });
  while (i < rows.length) { let j = i, grp = 0; while (j < rows.length && Math.abs(rows[j][0] - rows[i][0]) < 1e-9 * (1 + rows[i][0])) { grp += rows[j][1]; j++; } run += grp; if (run <= 0.05 + 1e-12) sizeExact = run; i = j; }
  out.exactSize[n] = { tables: rows.length, asymptoticSize: +asym.toFixed(4), exactTestSize: +sizeExact.toFixed(4) };
});

// 2. type I at n = 20..2000 (direct multinomial draws under the Benford null)
const ns = [20, 30, 50, 100, 200, 500, 1000, 2000], cmB = cum(P1);
ns.forEach(n => {
  const R = 20000; let a = 0, mad = 0, page = 0;
  for (let r = 0; r < R; r++) { const c = counts(n, cmB), f = legacyFlag(c); if (f.chi) a++; if (f.mad) mad++; if (f.page) page++; }
  const row = { R, asymptoticChi2: rate(a, R), nigriniMAD015: rate(mad, R), pageRule: rate(page, R) };
  if (n <= 200) { const Rm = n <= 50 ? 2000 : 800; let m = 0; for (let r = 0; r < Rm; r++) { const c = counts(n, cmB); if (X.mcP(c, P1, { B: 199, seed: 100 + r }).p < 0.05) m++; } row.mcChi2 = rate(m, Rm); row.R_mc = Rm; }
  out.typeI[n] = row;
});
// second and last digit, asymptotic type I (direct)
out.typeI2 = {}; [30, 100, 500].forEach(n => { const R = 10000; let a = 0, b = 0; const c2 = cum(P2), c0 = cum(PU);
  for (let r = 0; r < R; r++) { if (X.asymptoticP(counts(n, c2), P2) < 0.05) a++; if (X.asymptoticP(counts(n, c0), PU) < 0.05) b++; } out.typeI2[n] = { secondAsym: rate(a, R), lastAsym: rate(b, R) }; });

// 3. calibration table + check against Monte-Carlo power at the claimed minimum detectable mixture
const mix = pi => P1.map((b, i) => (1 - pi) * b + pi / 9);
[20, 30, 50, 100, 200, 500, 1000, 2000].forEach(n => {
  const c = X.calibrate(n); const row = { n, piMin: +c.piMin.toFixed(3), detectable: c.detectable, madAtPiMin: +c.madAtPiMin.toFixed(4), w: +c.w.toFixed(3) };
  const pi = Math.min(1, c.piMin), cm = cum(mix(pi)); let asymRej = 0; const R = 3000;
  for (let r = 0; r < R; r++) if (X.asymptoticP(counts(n, cm), P1) < 0.05) asymRej++;
  row.simPowerAsymptoticAtPiMin = rate(asymRej, R);
  row.mcPowerExactCritAtPiMin = +X.mcPower(n, P1, mix(pi), { B0: 3000, B1: 1500, seed: n }).power.toFixed(3);
  out.calibCheck.push(row);
});

// 4. power against planted fabrication (data-level, goes through digit extraction and screen())
const genuine = () => Math.round(Math.pow(10, 1 + 4 * U())); // whole decades -> exactly Benford (a fractional-decade range is NOT Benford)
const rounded5 = () => Math.max(5, 5 * Math.round(genuine() / 5));
const randDigits = len => { let s = 0; for (let i = 0; i < len; i++) s = s * 10 + Math.floor(U() * 10); return s; };
const invented = () => { const d = 1 + Math.floor(U() * 9), e = 1 + Math.floor(U() * 4); return d * Math.pow(10, e) + randDigits(e); };
const cmH = cum(P1.map((b, i) => 0.5 * b + 0.5 / 9));
const human = () => { let d = 0; const u = U(); while (d < 8 && u >= cmH[d]) d++; d += 1; const e = 1 + Math.floor(U() * 4); let v = d * Math.pow(10, e) + randDigits(e);
  const w = U(); const ld = w < 0.2 ? 0 : w < 0.4 ? 5 : Math.floor(U() * 10); return v - (v % 10) + ld; };
const gens = { genuine_log_uniform: genuine, rounded_to_5: rounded5, invented_uniform_digits: invented, human_like_bias: human };
[30, 100, 300].forEach(n => {
  out.power[n] = {};
  Object.keys(gens).forEach(name => {
    const R = n <= 100 ? 400 : 250; const h = { asymFirst: 0, exactFirst: 0, pageRule: 0, second: 0, last: 0, holmFamily: 0, gatedOut: 0 };
    for (let r = 0; r < R; r++) {
      const v = []; for (let i = 0; i < n; i++) v.push(gens[name]());
      const s = X.screen(v, { B: 399, seed: 1000 + r }); const t = s.tests;
      if (t[0].pAsymptotic < 0.05) h.asymFirst++; if (t[0].p < 0.05) h.exactFirst++;
      const c = t[0].counts; if (X.madStat(c, P1) >= 0.015 || t[0].pAsymptotic < 0.05) h.pageRule++;
      if (t[1].evaluable && t[1].p < 0.05) h.second++; if (t[2].evaluable && t[2].p < 0.05) h.last++;
      if (s.flagged.length) h.holmFamily++; if (!s.gate.rangeOk) h.gatedOut++;
    }
    Object.keys(h).forEach(k => h[k] = rate(h[k], R)); h.R = R; out.power[n][name] = h;
  });
});

// 5. false alarms on naturally non-Benford (narrow-range / bounded) data
const r2 = x => Math.round(x * 100) / 100;
const narrow = {
  "smd_abs_N_0.3_0.25_2dp": () => { for (;;) { const x = r2(Math.abs(0.3 + 0.25 * norm())); if (x > 0) return x; } },
  odds_ratio_lognormal_2dp: () => r2(Math.exp(0.2 + 0.3 * norm())),
  percentages_Beta_like_20_80: () => Math.round(20 + 60 * U()),
  sample_size_2_orders_loguniform_20_2000: () => Math.round(Math.pow(10, 1.3 + 2 * U())),
  sample_size_4_orders_loguniform_10_1e5: () => Math.round(Math.pow(10, 1 + 4 * U()))
};
[50, 100, 500].forEach(n => {
  out.falseAlarm[n] = {};
  Object.keys(narrow).forEach(name => {
    const R = n >= 500 ? 150 : 300; const h = { chi2p05_ungated: 0, pageRule_ungated: 0, gatePass: 0, gatedHolmFlag: 0, gateRangeOk: 0, secondP05_ungated: 0 };
    for (let r = 0; r < R; r++) {
      const v = []; for (let i = 0; i < n; i++) v.push(narrow[name]());
      const s = X.screen(v, { B: 299, seed: 2000 + r }); const c = s.tests[0].counts;
      const f = legacyFlag(c); if (f.chi) h.chi2p05_ungated++; if (f.page) h.pageRule_ungated++;
      if (s.gate.pass) h.gatePass++; if (s.gate.rangeOk) h.gateRangeOk++; if (s.flagged.length) h.gatedHolmFlag++;
      if (s.tests[1].evaluable && s.tests[1].p < 0.05) h.secondP05_ungated++;
    }
    Object.keys(h).forEach(k => h[k] = rate(h[k], R)); h.R = R; out.falseAlarm[n][name] = h;
  });
});
// 6. FWER of the full gated screen on genuine wide-range data
out.fwer = {}; [100, 300].forEach(n => { const R = 400; let f = 0; for (let r = 0; r < R; r++) { const v = []; for (let i = 0; i < n; i++) v.push(genuine());
  if (X.screen(v, { B: 299, seed: 3000 + r }).flagged.length) f++; } out.fwer[n] = { R, anyFlag: rate(f, R) }; });
fs.writeFileSync(path.join(__dirname, "results.json"), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
