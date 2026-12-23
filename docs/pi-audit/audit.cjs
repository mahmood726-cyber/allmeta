'use strict';
// Functional prediction-interval audit (protocol: docs/pi-audit/VALIDATION_PROTOCOL.md).
// Each in-scope app folder has an adapter that drives the page's own code (loaded by harness.cjs)
// on the pre-registered fixtures and returns the page's mu, SE, tau2 and PI (if any).
const path = require('path');
const H = require('./harness.cjs');
const REF = require('./fixtures/reference.json');

const Q = REF.quantiles;
const qt975 = (df) => Q['qt975_df' + df];
const Z975 = Q.qnorm975;

// ---------- fixtures ----------
const FX = ['F1_k1', 'F2_k2', 'F3_k10_het', 'F4_k10_hom', 'F5_bcg_k13'];
const fx = (name) => { const f = REF.fixtures[name]; return { name, k: f.k, yi: [].concat(f.yi), vi: [].concat(f.vi) }; };
// Binary (2x2) fixtures for pages that take counts: dat.bcg rows (tpos, tneg, cpos, cneg).
const BCG = [[4, 119, 11, 128], [6, 300, 29, 274], [3, 228, 11, 209], [62, 13536, 248, 12619], [33, 5036, 47, 5761],
  [180, 1361, 372, 1079], [8, 2537, 10, 619], [505, 87886, 499, 87892], [29, 7470, 45, 7232], [17, 1699, 65, 1600],
  [186, 50448, 141, 27197], [5, 2493, 3, 2338], [27, 16886, 29, 17825]];
const HOMBIN = Array.from({ length: 10 }, () => [20, 80, 30, 70]); // identical tables: tau2 = 0
const BIN = { F1_k1: BCG.slice(0, 1), F2_k2: BCG.slice(0, 2), F3_k10_het: BCG.slice(0, 10), F4_k10_hom: HOMBIN, F5_bcg_k13: BCG };
// Single-arm counts (proportion pages): the BCG vaccinated arms; homogeneous: 10 x (20/100).
const PROP = { F1_k1: BCG.slice(0, 1).map((r) => [r[0], r[0] + r[1]]), F2_k2: BCG.slice(0, 2).map((r) => [r[0], r[0] + r[1]]),
  F3_k10_het: BCG.slice(0, 10).map((r) => [r[0], r[0] + r[1]]), F4_k10_hom: Array.from({ length: 10 }, () => [20, 100]),
  F5_bcg_k13: BCG.map((r) => [r[0], r[0] + r[1]]) };
const kOf = (name) => REF.fixtures[name].k;

const lines = (f, fmt) => f.yi.map((y, i) => fmt(y, Math.sqrt(f.vi[i]), f.vi[i], i)).join('\n');
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);

// ---------- classification (protocol 4.3) ----------
const REL = 1e-6;
const close = (a, b) => Math.abs(a - b) <= REL * Math.abs(b);
function classifyRun(k, out) {
  if (!out || out.notRun) return { cls: k < 2 ? 'NONE_K_LT_2' : 'NOT_RUN', note: out && out.notRun };
  const lo = num(out.piLo), hi = num(out.piHi);
  if (k < 2) return { cls: lo !== null && hi !== null ? 'SHOWN_K_LT_2' : 'NONE_K_LT_2' };
  if (lo === null || hi === null) return num(out.tau2) === null ? { cls: 'NOT_RUN', note: 'no finite tau2: no RE fit observed' } : { cls: 'MISSING', tau2: out.tau2 };
  const mid = (lo + hi) / 2, half = (hi - lo) / 2;
  if (num(out.mu) === null || num(out.tau2) === null || out.tau2 < 0) return { cls: 'OTHER', note: 'mu or tau2 is not a finite number' };
  if (Math.abs(mid - out.mu) > 1e-6 * Math.max(half, Math.abs(out.mu))) return { cls: 'OTHER', note: 'interval is not centred on mu' };
  const ses = [out.se, out.seAlt].filter((s) => num(s) !== null);
  const cand = [['T_K1', qt975(k - 1)], ['Z', Z975]];
  if (k >= 3) cand.push(['T_K2', qt975(k - 2)]);
  for (const se of ses) {
    const qv = (hi - lo) / (2 * Math.sqrt((out.tau2 || 0) + se * se));
    for (const [c, ref] of cand) if (close(qv, ref)) return { cls: c, q: qv, se: se === out.se ? 'se' : 'seAlt' };
  }
  const q0 = ses.length ? (hi - lo) / (2 * Math.sqrt((out.tau2 || 0) + ses[0] * ses[0])) : null;
  return { cls: 'OTHER', q: q0 };
}
const ORDER = ['T_K1', 'MISSING', 'T_K2', 'Z', 'OTHER'];
function folderClass(runs) {
  let worst = null, kLt2 = false, notRun = [], k2Missing = false;
  for (const [name, r] of Object.entries(runs)) {
    if (r.cls === 'SHOWN_K_LT_2') kLt2 = true;
    else if (r.cls === 'NOT_RUN') notRun.push(name);
    else if (ORDER.includes(r.cls) && (worst === null || ORDER.indexOf(r.cls) > ORDER.indexOf(worst))) worst = r.cls;
  }
  // Amendment A3: a page that gives the t_{k-1} PI for every k >= 3 fixture but withholds it at k = 2
  // is T_K1 with the flag k2Missing (a conservative display choice, not a wrong interval).
  const big = Object.entries(runs).filter(([n]) => kOf(n) >= 3).map(([, r]) => r.cls).filter((c) => c !== 'NOT_RUN');
  if (worst === 'MISSING' && runs.F2_k2 && runs.F2_k2.cls === 'MISSING' && big.length && big.every((c) => c === 'T_K1')) { worst = 'T_K1'; k2Missing = true; }
  // a fixture that did not run is missing evidence, so the interval cannot be certified (Codex #802)
  // (a page that says it needs k >= 3 has answered the k = 2 fixture: recorded as k2Refused, not as a failure)
  const k2Refused = !!(runs.F2_k2 && runs.F2_k2.cls === 'NOT_RUN' && /^page refuses/.test(runs.F2_k2.note || ''));
  if (notRun.filter((n) => !(k2Refused && n === 'F2_k2')).length && worst === 'T_K1') worst = 'INCOMPLETE';
  return { cls: worst || 'NOT_CALLABLE', kLt2, k2Missing, k2Refused, notRun };
}

// Secondary check: page PI vs R reference for the same estimator (abs 1e-6).
function vsR(fxName, method, out) {
  const f = REF.fixtures[fxName].fits && REF.fixtures[fxName].fits[method];
  if (!f || num(out.mu) === null) return null;
  // fit: |mu| and |tau2| differences; pi: difference from the t_{k-1} reference PI (null if no PI)
  const fit = Math.max(Math.abs(out.mu - f.mu), Math.abs((out.tau2 ?? NaN) - f.tau2));
  const pi = num(out.piLo) !== null ? Math.max(Math.abs(out.piLo - f.pi_t1_lb), Math.abs(out.piHi - f.pi_t1_ub)) : null;
  return { fit, pi };
}

// ---------- adapters ----------
// Each: { kind, input, method, run(fxName, page) -> { mu, se, seAlt?, tau2, piLo, piHi } | { notRun } }
// page = H.loadPage(app) result (fresh per folder; runs reuse it in fixture order).
const A = {};

A['heterogeneity'] = { kind: 'A1', input: 'label, est, se', method: 'PM', via: 'window.__almHetCompute(text, "pm") (page computeAll)',
  run(n, p) { const f = fx(n); const r = p.g.__almHetCompute(lines(f, (y, s, v, i) => `S${i + 1}, ${y}, ${s}`), 'pm');
    if (!r || r.notPooled) return { notRun: 'page refuses k=' + f.k };
    return { mu: r.sum.mu, se: r.sum.se, seAlt: r.sum.seHKSJ, tau2: r.tau2, piLo: r.pi && r.pi.lo, piHi: r.pi && r.pi.hi }; } };

A['workbench'] = { kind: 'A1', input: 'est, se', method: 'PM', via: 'window.__almWorkbench(studies) (page poolAll)',
  run(n, p) { const f = fx(n); const r = p.g.__almWorkbench(f.yi.map((y, i) => ({ est: y, se: Math.sqrt(f.vi[i]) })));
    return r ? { mu: r.mu, se: r.se, tau2: r.tau2, piLo: r.piLo, piHi: r.piHi } : { notRun: 'null result' }; } };

A['correlation-ma'] = { kind: 'A1', input: 'label, r, n with r = tanh(yi), n = 1/vi + 3 (exact z-scale round trip)', method: 'REML',
  via: 'f-data + f-method=REML, window.__almCorrValidationRun(), window._almLastCorrMA()',
  run(n, p) { const f = fx(n); p.set({ 'f-data': lines(f, (y, s, v, i) => `S${i + 1}, ${Math.tanh(y)}, ${1 / v + 3}`), 'f-method': 'REML' });
    p.g.__almCorrValidationRun(); const r = p.g._almLastCorrMA();
    if (!r) return { notRun: 'page refuses k=' + f.k };
    return { mu: r.mu_z, se: r.se_z, tau2: r.tau2_z, piLo: r.r_pi_lo == null ? null : Math.atanh(r.r_pi_lo), piHi: r.r_pi_hi == null ? null : Math.atanh(r.r_pi_hi) }; } };

A['rmst-ma'] = { kind: 'A1', input: 'label, diff, se', method: 'REML', via: 'f-data input event, window._almLastRMST()',
  run(n, p) { const f = fx(n); p.set({ 'f-data': lines(f, (y, s, v, i) => `S${i + 1}, ${y}, ${s}`), 'f-method': 'REML' });
    p.fire('f-data', 'input'); const r = p.g._almLastRMST();
    if (!r || r.k !== f.k) return { notRun: 'page refuses k=' + f.k };
    return { mu: r.mu, se: r.se, tau2: r.tau2, piLo: r.piLo, piHi: r.piHi }; } };

const ctx = { fx, lines, BIN, PROP, kOf, H };
for (const f of ['adapters-a1.cjs', 'adapters-a2.cjs', 'adapters-h.cjs']) {
  let mod = null;
  try { mod = require('./' + f); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND' || !String(e.message).includes(f)) throw e; }
  if (mod) Object.assign(A, mod(ctx));
}

// ---------- engine layer (protocol section 5): shared engines called directly ----------
// Each returns the engine's own univariate RE output for fixture n. opts.transform plants defects.
const ENGINES = {
  'ma-core pool() default': { files: ['ma-core.js'], method: 'PM', run: (g, f) => g.AlmMaCore.pool(f.yi, f.vi, {}) },
  'ma-core pool({ pi: true })': { files: ['ma-core.js'], method: 'PM', run: (g, f) => g.AlmMaCore.pool(f.yi, f.vi, { pi: true }) },
  'ma-core predictionInterval()': { files: ['ma-core.js'], method: 'PM',
    run: (g, f) => { const r = g.AlmMaCore.pool(f.yi, f.vi, {}); const pi = g.AlmMaCore.predictionInterval({ mu: r.mu, se: r.se, tau2: r.tau2, k: r.k }); return Object.assign({}, r, { piLo: pi ? pi.lo : null, piHi: pi ? pi.hi : null }); } },
  'cross-design fitAll().naive': { files: ['ma-core.js', 'cross-design.js'], method: 'DL',
    run: (g, f) => { const r = g.AlmCrossDesign.fitAll(f.yi.map((y, i) => ({ label: 'S' + i, yi: y, vi: f.vi[i], design: 'rct' })), {}).naive; return { mu: r.mu, se: r.sePost, tau2: r.tau2, piLo: r.pi_lo ?? null, piHi: r.pi_hi ?? null }; } },
  'cross-network-synthesis fit()': { files: ['ma-core.js', 'cross-network-synthesis.js'], method: 'DL',
    run: (g, f) => { const r = g.AlmCrossNetwork.fit(f.yi.map((y, i) => ({ contrast: 'A-B', yi: y, vi: f.vi[i], design: 'rct' }))).contrasts['A-B']; return { mu: r.mu_anchor, se: r.se_anchor, tau2: r.tau2_rct, piLo: r.pi_lo ?? null, piHi: r.pi_hi ?? null }; } },
  'quantile-ma-v1 analyze()': { files: ['ma-core.js', 'quantile-ma-v1.js'], method: 'DL',
    run: (g, f) => { const r = g.AlmQuantileMA.analyze({ quantiles: [0.25, 0.75], studies: f.yi.map((y, i) => ({ label: 'S' + i, est: [y, y], se: [Math.sqrt(f.vi[i]), Math.sqrt(f.vi[i])] })) }); if (!r.ok) return { notRun: r.error }; const q = r.profile[0]; return { mu: q.est, se: q.se, tau2: q.tau2, piLo: q.piLo ?? null, piHi: q.piHi ?? null }; } },
  'registry-pubbias-v1 assess()': { files: ['ma-core.js', 'egger.js', 'registry-pubbias-v1.js'], method: 'PM',
    run: (g, f) => { const r = g.AlmRegistryPubbias.assess({ published: f.yi.map((y, i) => ({ label: 'S' + i, est: y, se: Math.sqrt(f.vi[i]) })), ghosts: [] }); if (!r.ok) return { notRun: r.error }; const s = r.published; return { mu: s.mu, se: s.se, tau2: s.tau2, piLo: s.piLo ?? null, piHi: s.piHi ?? null }; } },
};
function auditEngine(name, opts) {
  const e = ENGINES[name]; const g = H.loadEngines(e.files, opts); const runs = {}, raw = {};
  for (const n of FX) { let out; try { out = e.run(g, fx(n)); } catch (err) { out = { notRun: 'threw: ' + err.message }; } raw[n] = out; runs[n] = classifyRun(kOf(n), out); }
  return Object.assign({ engine: name, runs, raw }, folderClass(runs));
}

module.exports = { A, ENGINES, auditEngine, FX, BIN, PROP, fx, kOf, lines, classifyRun, folderClass, vsR, REF, H, qt975, Z975 };
