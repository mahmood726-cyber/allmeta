// brms bench, lane D (count, rate, diagnostic-accuracy, missing-outcome and survival-reconstruction engines).
// Each test pins that an engine does not show, ON THESE INPUTS, a fault of a class found in an audit of the R
// package brms (register: r-package-bug-registers/brms_register.csv, cause ids C001..C023). They are analogues:
// allmeta has no zero-inflated, hurdle or autoregressive models, so the class is tested, not the brms function.
//   C001  an option or bound that should change nothing changes the estimate
//   C004  results paired with inputs in a different row order (order of studies must not matter)
//   C006  a fixed sum or quadrature that is biased for large counts or large heterogeneity
//   C009  probabilities outside [0, 1]
// Reference values are computed here by brute force (fine trapezoid sums, direct products), not copied from a fit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const req = (p) => require(path.join(root, p));
globalThis.AlmMaCore = req('shared/ma-core.js');
const Rate = req('shared/rate-glmm.js'), Rare = req('shared/rare-events-glmm.js'), BB = req('shared/beta-binomial-ma.js');
const DtaG = req('shared/dta-glmm.js'), DtaB = req('shared/dta-bivariate.js'), Miss = req('shared/missing-outcome.js');
const Nph = req('shared/nma-survival-nph.js');
req('shared/km-guyot-v1.js'); const Km = globalThis.AlmKmGuyot;
const lgamma = Rate._dist.lgamma;

const PERM = [3, 0, 5, 1, 4, 2];
const permute = (a) => PERM.filter((i) => i < a.length).map((i) => a[i]);
// largest relative difference over the scalar results of two fits (per-study arrays are skipped: they permute)
function worst(a, b) {
  let w = 0;
  (function rec(x, y, key) {
    if (typeof x === 'number' && typeof y === 'number') { if (isFinite(x) || isFinite(y)) w = Math.max(w, Math.abs(x - y) / Math.max(1, Math.abs(x))); }
    else if (x && y && typeof x === 'object') for (const k of Object.keys(x)) {
      if (/iter|grad|studies|rows|yi|vi|kept|dropped|points|Region|sroc|hess|cov|labels|start|raw|params|indiv|^y$|^S$|weight|resid|data|per/i.test(k)) continue;
      rec(x[k], y[k], k);
    }
  })(a, b, '');
  return w;
}

// ---- C006: quadrature for the Poisson-normal likelihood ----
function poissonNormalRef(x, t, mu, tau) {            // trapezoid on 40,001 points over b in [-14, 14]
  let s = 0;
  for (let i = 0; i < x.length; i++) {
    const N = 40001, h = 28 / (N - 1), terms = new Float64Array(N); let mx = -Infinity;
    for (let j = 0; j < N; j++) { const b = -14 + j * h, e = Math.log(t[i]) + mu + tau * b; const v = x[i] * e - Math.exp(e) - lgamma(x[i] + 1) - 0.5 * b * b - 0.5 * Math.log(2 * Math.PI); terms[j] = v; if (v > mx) mx = v; }
    let q = 0; for (let j = 0; j < N; j++) q += Math.exp(terms[j] - mx);
    s += mx + Math.log(q * h);
  }
  return s;
}
const QCASES = [
  { name: 'small counts with a zero', x: [2, 5, 1, 0, 7], t: [100, 200, 50, 80, 300], mu: -3.5, tau: 0.5, tol7: 1e-5, tol31: 1e-9 },
  { name: 'tens of thousands of events', x: [12000, 50000, 9000], t: [1e6, 2e6, 5e5], mu: -4.3, tau: 0.4, tol7: 1e-9, tol31: 1e-9 },
  { name: 'person-time of a millionth of a unit', x: [1, 2, 0], t: [1e-6, 3e-6, 1e-6], mu: 13, tau: 1, tol7: 5e-4, tol31: 1e-8 },
  { name: 'tau = 3 with zeros and hundreds of events', x: [0, 50, 1, 0, 700], t: [100, 200, 50, 80, 300], mu: -3, tau: 3, tol7: 1e-2, tol31: 5e-5 },
];
for (const c of QCASES) test(`C006 rate-glmm: adaptive quadrature equals a brute-force integral (${c.name})`, () => {
  const ref = poissonNormalRef(c.x, c.t, c.mu, c.tau);
  assert.ok(Math.abs(Rate.logLikSingle(c.x, c.t, c.mu, c.tau * c.tau, 7) - ref) < c.tol7, '7 points (the default, as metafor)');
  assert.ok(Math.abs(Rate.logLikSingle(c.x, c.t, c.mu, c.tau * c.tau, 31) - ref) < c.tol31, '31 points');
});

test('C006 beta-binomial-ma: the large-arm series equals the direct product formula (arms of 1 to 100,000)', () => {
  const expit = (v) => 1 / (1 + Math.exp(-v));
  const lch = (n, y) => { const m = Math.min(y, n - y); let s = 0; for (let i = 1; i <= m; i++) s += Math.log((n - m + i) / i); return s; };
  for (const n of [1, 2, 64, 65, 1000, 100000]) for (const yf of [0, 0.001, 0.3, 1]) for (const g of [0, 1e-9, 1e-3, 0.05, 1, 1e5]) for (const b0 of [-8, -2, 0, 3]) {
    const y = Math.round(yf * n), mu = expit(b0); let ref = lch(n, y);
    for (let k = 0; k < y; k++) ref += Math.log(mu + k * g);
    for (let k = 0; k < n - y; k++) ref += Math.log(1 - mu + k * g);
    for (let k = 0; k < n; k++) ref -= Math.log(1 + k * g);
    const got = BB.loglik([{ y, n, x: 0, c: lch(n, y) }], b0, 0, g);
    assert.ok(Math.abs(got - ref) <= 1e-6 * Math.max(1, Math.abs(ref)), `n ${n} y ${y} gamma ${g} b0 ${b0}: ${got} vs ${ref}`);
  }
});

// ---- unit of person-time ----
test('rate-glmm: the unit of person-time only shifts the log rate (x 1000 and / 1,000,000)', () => {
  const x = [2, 5, 1, 0, 7, 12], t = [100, 200, 50, 80, 300, 150], f = Rate.single(x, t);
  for (const m of [1000, 1e-6]) {
    const g = Rate.single(x, t.map((v) => v * m));
    assert.ok(Math.abs(g.estimate + Math.log(m) - f.estimate) < 1e-9);
    assert.ok(Math.abs(g.tau2 - f.tau2) < 1e-9);
    assert.ok(Math.abs(g.se - f.se) < 1e-6);
  }
});

// ---- C001: options and rows that carry no information ----
const A = [3, 0, 5, 2, 8], TA = [100, 120, 90, 60, 200], B = [6, 2, 9, 0, 10], TB = [110, 100, 95, 70, 190];
for (const model of ['UM.FS', 'UM.RS', 'CM.EL']) test(`C001 rate-glmm ${model}: drop00 changes nothing without a double-zero study, and a dropped study equals its absence`, () => {
  const f = Rate.ratio(A, TA, B, TB, { model });
  const g = Rate.ratio(A, TA, B, TB, { model, drop00: false });
  assert.equal(g.estimate, f.estimate); assert.equal(g.tau2, f.tau2); assert.equal(g.logLik, f.logLik);
  const h = Rate.ratio(A.concat([0]), TA.concat([50]), B.concat([0]), TB.concat([50]), { model });
  assert.deepEqual(h.dropped, [5]);
  assert.equal(h.estimate, f.estimate); assert.equal(h.se, f.se); assert.equal(h.tau2, f.tau2);
});

const BIN = [[1, 100, 4, 100], [0, 50, 3, 50], [2, 200, 6, 210], [1, 80, 2, 80], [3, 300, 7, 290], [9, 120, 4, 115]]
  .map((r, i) => ({ label: 's' + i, events_T: r[0], n_T: r[1], events_C: r[2], n_C: r[3] }));
for (const fn of ['fitUMFS', 'fitUMRS', 'fitCMAL', 'fitCMEL']) test(`C001 rare-events-glmm ${fn}: a double-zero study is named, dropped, and changes nothing`, () => {
  const f = Rare[fn](BIN), g = Rare[fn](BIN.concat([{ label: 'none', events_T: 0, n_T: 40, events_C: 0, n_C: 45 }]));
  assert.ok(f.ok && g.ok);
  assert.deepEqual(g.dropped00_labels, ['none']);
  assert.ok(Math.abs(g.theta - f.theta) < 1e-9 && Math.abs(g.se_theta - f.se_theta) < 1e-9 && Math.abs(g.tau2 - f.tau2) < 1e-9);
});

test('C001 missing-outcome: with no missing participant every strategy equals the available-case analysis', () => {
  const st = [{ label: 'a', ee: 10, ne: 100, me: 0, ec: 15, nc: 100, mc: 0 }, { label: 'b', ee: 5, ne: 60, me: 0, ec: 9, nc: 62, mc: 0 }, { label: 'c', ee: 20, ne: 150, me: 0, ec: 22, nc: 140, mc: 0 }];
  for (const sm of ['OR', 'RR', 'RD']) {
    const all = Miss.sensitivity(st, { sm });
    assert.equal(all.length, 9);
    for (const r of all) {
      assert.ok(Math.abs(r.random.te - all[0].random.te) < 1e-12, `${sm} ${r.method}`);
      assert.ok(Math.abs(r.random.se - all[0].random.se) < 1e-12, `${sm} ${r.method}`);
    }
    const imor = Miss.analyse(st, { sm, method: 'IMOR', imorE: 5, imorC: 0.2 });
    assert.ok(Math.abs(imor.random.te - all[0].random.te) < 1e-12);
  }
});

const DTA = [[20, 5, 8, 60], [35, 10, 12, 90], [15, 3, 20, 70], [50, 12, 9, 120], [28, 9, 15, 80], [40, 4, 6, 77]].map((r) => ({ tp: r[0], fn: r[1], fp: r[2], tn: r[3] }));
test('C001 dta-bivariate: the continuity-correction rule changes nothing when no cell is zero', () => {
  for (const method of ['reml', 'ml', 'mm', 'vc', 'fixed']) {
    const f = DtaB.fit(DTA, { method, correctionControl: 'all' });
    for (const cc of ['single', 'none']) assert.equal(worst(f, DtaB.fit(DTA, { method, correctionControl: cc })), 0, `${method} ${cc}`);
  }
});

// ---- C004: the order of the studies ----
test('C004 order of studies: rate-glmm, rare-events-glmm, beta-binomial-ma, missing-outcome', () => {
  const x = [2, 5, 0, 9, 7, 12], t = [100, 200, 50, 80, 300, 150], x2 = [4, 3, 2, 1, 15, 6], t2 = [90, 210, 60, 85, 280, 160];
  assert.ok(worst(Rate.single(x, t), Rate.single(permute(x), permute(t))) < 1e-8);
  for (const model of ['UM.FS', 'UM.RS', 'CM.EL'])
    assert.ok(worst(Rate.ratio(x, t, x2, t2, { model }), Rate.ratio(permute(x), permute(t), permute(x2), permute(t2), { model })) < 1e-6, model);
  for (const fn of ['fitUMFS', 'fitUMRS', 'fitCMAL', 'fitCMEL']) assert.ok(worst(Rare[fn](BIN), Rare[fn](permute(BIN))) < 1e-5, fn);
  assert.ok(worst(BB.fit(BIN), BB.fit(permute(BIN))) < 1e-8);
  const ms = BIN.map((r, i) => ({ label: r.label, ee: r.events_T, ne: r.n_T, me: 3 * i, ec: r.events_C, nc: r.n_C, mc: 17 - 2 * i }));
  for (const method of ['IMOR', 'GH', 'w', 'pc']) assert.ok(worst(Miss.analyse(ms, { sm: 'OR', method, imorE: 2, imorC: 0.5 }), Miss.analyse(permute(ms), { sm: 'OR', method, imorE: 2, imorC: 0.5 })) < 1e-12, method);
});

test('C004 order of studies: dta-glmm (Laplace and 5 x 5 points) and dta-bivariate (five estimators)', () => {
  const d = DTA.map((r, i) => (i === 1 ? { ...r, fn: 0 } : r));
  for (const nAGQ of [1, 5]) assert.ok(worst(DtaG.fit(d, { nAGQ }), DtaG.fit(permute(d), { nAGQ })) < 1e-6, 'nAGQ ' + nAGQ);
  for (const method of ['reml', 'ml', 'mm', 'vc', 'fixed']) assert.ok(worst(DtaB.fit(d, { method }), DtaB.fit(permute(d), { method })) < 1e-7, method);
});

test('C004 order of rows: nma-survival-nph gives the same interval and pooled hazard ratios', () => {
  const rows = [];
  for (const [s, arms] of [['S1', ['A', 'B']], ['S2', ['A', 'B']], ['S3', ['C', 'A']], ['S4', ['A', 'B', 'C']]]) for (const iv of ['1', '2', '10'])
    arms.forEach((tr, j) => rows.push({ study: s, treatment: tr, interval: iv, events: 10 + 3 * j + (s === 'S2' ? 4 : 0) + (iv === '2' ? 5 : 0), ptime: 100 + 10 * j }));
  const f = Nph.fit(rows), g = Nph.fit(rows.slice().reverse());
  assert.deepEqual(f.intervalIds, ['1', '2', '10']);
  assert.deepEqual(g.intervalIds, f.intervalIds);
  for (const tr of ['B', 'C']) {
    assert.ok(Math.abs(f.pooled[tr].logHR - g.pooled[tr].logHR) < 1e-12 && Math.abs(f.pooled[tr].se - g.pooled[tr].se) < 1e-12);
    for (const iv of f.intervalIds) assert.ok(Math.abs(f.intervals[iv].effects[tr].logHR - g.intervals[iv].effects[tr].logHR) < 1e-12);
  }
});

test('C004 / censoring: Kaplan-Meier reconstruction keeps every participant, in range, whatever the order of the digitised points', () => {
  let seed = 11; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let rep = 0; rep < 4; rep++) {
    const N = 40 + Math.floor(rnd() * 300), T = 24, pts = [{ t: 0, s: 1 }]; let s = 1; const rate = 0.03 + 0.05 * rnd();
    for (let t = 0.5; t <= T; t += 0.5) { s *= Math.exp(-rate * 0.5 * (0.5 + rnd())); pts.push({ t, s: +s.toFixed(4) }); }
    const at = (t) => pts.filter((p) => p.t <= t).pop().s;
    const risk = [0, 6, 12, 18, 24].map((t) => ({ t, n: Math.round(N * at(t) * (1 - 0.01 * t)) })); risk[0].n = N;
    const r = Km.reconstruct(pts, risk, NaN, 1), ipd = r.ipd;
    assert.equal(ipd.length, N);
    assert.ok(ipd.every((p) => p.time >= 0 && p.time <= T + 1e-9 && (p.event === 0 || p.event === 1)));
    assert.ok(r.points.every((p) => p.d >= 0 && p.cen >= 0));
    assert.deepEqual(Km.reconstruct(pts.slice().reverse(), risk, NaN, 1).ipd, ipd);
    const km = (t) => { let v = 1; for (const u of [...new Set(ipd.filter((p) => p.event === 1 && p.time <= t).map((p) => p.time))].sort((a, b) => a - b)) v *= 1 - ipd.filter((p) => p.event === 1 && p.time === u).length / ipd.filter((p) => p.time >= u).length; return v; };
    for (const t of [6, 12, 18, 24]) assert.ok(Math.abs(km(t) - at(t)) < 0.05, `rep ${rep} t ${t}`);
  }
});

// ---- C009: probabilities stay inside [0, 1]; derived summaries follow from the estimates ----
test('C009 dta-glmm: intervals and regions stay inside [0, 1] with a zero cell and all-positive studies; ratios follow from the estimates', () => {
  const d = [{ tp: 30, fn: 0, fp: 1, tn: 99 }, { tp: 12, fn: 0, fp: 0, tn: 50 }, { tp: 45, fn: 2, fp: 3, tn: 140 }, { tp: 20, fn: 1, fp: 0, tn: 61 }, { tp: 8, fn: 0, fp: 2, tn: 30 }];
  const f = DtaG.fit(d, { nAGQ: 5 });
  for (const s of [f.sens, f.spec]) for (const v of [s.estimate, s.lower, s.upper]) if (v != null) assert.ok(v >= 0 && v <= 1, String(v));
  for (const region of [f.confidenceRegion, f.predictionRegion]) if (region) assert.ok(region.every((p) => p.fpr >= 0 && p.fpr <= 1 && p.sens >= 0 && p.sens <= 1));
  assert.ok(Math.abs(Math.log(f.lrPos.estimate) - (Math.log(f.sens.estimate) - Math.log(1 - f.spec.estimate))) < 1e-9);
  assert.ok(Math.abs(Math.log(f.lrNeg.estimate) - (Math.log(1 - f.sens.estimate) - Math.log(f.spec.estimate))) < 1e-9);
  assert.ok(Math.abs(Math.log(f.dor.estimate) - (f.par.muA + f.par.muB)) < 1e-12);
});

test('C009 proportion-ma: browser GLMM and single-rate pooling give proportions in [0, 1] and rates of 0 or more (IR, IRLN, IRFT)', () => {
  globalThis.AlmTail = req('shared/upper-tail.js');
  const Prop = req('proportion-ma/glmm-browser.js'), Single = req('proportion-ma/single-arm.js');
  for (const rows of [[[0, 10], [10, 10], [3, 50], [40, 45]], [[0, 1], [1, 1], [1, 1], [0, 1], [3, 7]], [[12, 1e7], [30, 2e7], [1, 5e6]]]) for (const nAGQ of [1, 7]) {
    const f = Prop.fit(rows.map((r) => ({ x: r[0], n: r[1] })), { nAGQ });
    if (f.status !== 'ok') continue;                       // a refusal is not a wrong number
    for (const key of ['estimate', 'estimateLo', 'estimateHi', 'predictLo', 'predictHi']) if (f[key] != null) assert.ok(f[key] >= 0 && f[key] <= 1, `${key} ${f[key]}`);
    assert.ok(f.estimateLo <= f.estimate && f.estimate <= f.estimateHi);
  }
  const rates = [{ events: 0, time: 12 }, { events: 1, time: 300 }, { events: 0, time: 45 }, { events: 2, time: 90 }, { events: 40, time: 100 }];
  for (const sm of ['IR', 'IRLN', 'IRFT']) for (const studyCi of ['NAsm', 'Poisson']) {
    const f = Single.fit(rates, { sm, tau: 'DL', studyCi });
    for (const v of Object.values(f.display)) assert.ok(v >= 0, `${sm} pooled ${v}`);
    for (const s of f.studies) { assert.ok(s.display.lower >= 0 && s.display.lower <= s.display.est + 1e-12 && s.display.est <= s.display.upper + 1e-12, `${sm} ${studyCi} study ${JSON.stringify(s.display)}`); }
    assert.ok(f.display.predictLower <= f.display.random + 1e-12 && f.display.random <= f.display.predictUpper + 1e-12);
  }
});
