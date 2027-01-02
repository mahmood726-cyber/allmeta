'use strict';
// Two page faults found by the live R comparison (panels bic_models and tsa), fixed together:
//  1. bic_models: fitSelectionModelRoBMA tested `.ok` on a result that has `available`, and used `adjusted` (an object) as a number,
//     so the selection model always got BIC = 2000; RE used the REML tau2 in an ML BIC; PET/PEESE centred on unweighted means and
//     reported the pooled-mean SE instead of the intercept SE.
//  2. tsa: boundary = z(.975) / sqrt(information fraction) is not a calibrated O'Brien-Fleming boundary.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const P = require('./page_closure.cjs');
const cases = JSON.parse(fs.readFileSync(path.join(__dirname, 'bic_tsa_cases.json'), 'utf8'));
const page = P.load(['robustBayesianMA', 'trialSequentialAnalysis', 'fitSelectionModelRoBMA'], ['robustBayesianMA', 'trialSequentialAnalysis', 'fitSelectionModelRoBMA']);
const G = require('../../shared/gsdesign.js');
const Z975 = 1.959963984540054;

// ---------- independent reference arithmetic (no page code) ----------
const lnorm = (y, m, v) => -0.5 * (Math.log(2 * Math.PI * v) + (y - m) ** 2 / v);
function reML(y, v) {                       // profile-likelihood maximiser by bisection on the score
  const prof = (t) => { const w = v.map((x) => 1 / (x + t)), W = w.reduce((a, b) => a + b, 0); return { w, W, m: w.reduce((a, x, i) => a + x * y[i], 0) / W }; };
  const score = (t) => { const p = prof(t); return 0.5 * y.reduce((a, yi, i) => a + (yi - p.m) ** 2 / (v[i] + t) ** 2 - 1 / (v[i] + t), 0); };
  let t = 0;
  if (score(0) > 0) { let lo = 0, hi = 1; while (score(hi) > 0) hi *= 2; for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; score(mid) > 0 ? lo = mid : hi = mid; } t = (lo + hi) / 2; }
  const p = prof(t);
  return { t, theta: p.m, se: Math.sqrt(1 / p.W), ll: y.reduce((a, yi, i) => a + lnorm(yi, p.m, v[i] + t), 0) };
}
function wls(y, v, x) {                     // 2x2 normal equations, inverse by hand
  const w = v.map((a) => 1 / a); let a = 0, b = 0, c = 0, d = 0, e = 0;
  for (let i = 0; i < y.length; i++) { a += w[i]; b += w[i] * x[i]; c += w[i] * x[i] * x[i]; d += w[i] * y[i]; e += w[i] * x[i] * y[i]; }
  const det = a * c - b * b, b0 = (c * d - b * e) / det, b1 = (a * e - b * d) / det;
  return { theta: b0, se: Math.sqrt(c / det), ll: y.reduce((s, yi, i) => s + lnorm(yi, b0 + b1 * x[i], v[i]), 0) };
}

test('the selection model enters the comparison with its real BIC (was always 2000)', () => {
  for (const [name, d] of Object.entries(cases.bic)) {
    const r = page.robustBayesianMA(d.yi, d.vi), sel = r.models.find((m) => m.name === 'Selection');
    assert.ok(!sel.excluded, `${name}: selection model excluded: ${sel.exclusionReason}`);
    assert.notEqual(sel.bic, 2000, `${name}: the placeholder BIC 2000 was used`);
    assert.ok(Number.isFinite(sel.bic) && Number.isFinite(sel.theta) && Number.isFinite(sel.se) && sel.se > 0, `${name}: ${JSON.stringify(sel)}`);
    assert.ok(Math.abs(sel.bic - (-2 * sel.ll + 2 * Math.log(d.yi.length))) < 1e-9, `${name}: BIC is -2 logLik + 2 ln k`);
  }
});

test('a selection model that cannot be fitted is excluded with a reason, not given BIC 2000', () => {
  const s = page.fitSelectionModelRoBMA([0.3], [0.04], [0.2]);        // one study: veveaHedgesSelection says available: false
  assert.equal(s.excluded, true);
  assert.match(s.exclusionReason, /at least 2 studies/);
  assert.equal(s.bic, Infinity);
  const r = page.robustBayesianMA([0.3, 0.1], [0.04, 0.09]);
  const w = r.models.reduce((a, m) => a + m.weight, 0);
  assert.ok(Math.abs(w - 1) < 1e-12 && r.models.every((m) => Number.isFinite(m.weight)));
});

test('RE is an ML fit, PET/PEESE are weighted regressions with the intercept SE', () => {
  for (const [name, d] of Object.entries(cases.bic)) {
    const k = d.yi.length, sei = d.vi.map(Math.sqrt), m = Object.fromEntries(page.robustBayesianMA(d.yi, d.vi).models.map((x) => [x.name, x]));
    const re = reML(d.yi, d.vi), pet = wls(d.yi, d.vi, sei), pee = wls(d.yi, d.vi, d.vi);
    const chk = (label, got, want) => assert.ok(Math.abs(got - want) < 1e-8, `${name} ${label}: page ${got} reference ${want}`);
    chk('RE theta', m['RE (no bias)'].theta, re.theta); chk('RE se', m['RE (no bias)'].se, re.se); chk('RE ll', m['RE (no bias)'].ll, re.ll);
    chk('RE bic', m['RE (no bias)'].bic, -2 * re.ll + 2 * Math.log(k));
    chk('PET theta', m.PET.theta, pet.theta); chk('PET se', m.PET.se, pet.se); chk('PET bic', m.PET.bic, -2 * pet.ll + 2 * Math.log(k));
    chk('PEESE theta', m.PEESE.theta, pee.theta); chk('PEESE se', m.PEESE.se, pee.se); chk('PEESE bic', m.PEESE.bic, -2 * pee.ll + 2 * Math.log(k));
  }
});

test('model averaging: BIC weights sum to 1 and theta/SE/P(effect) follow from them', () => {
  for (const d of Object.values(cases.bic)) {
    const r = page.robustBayesianMA(d.yi, d.vi), m = r.models;
    const minB = Math.min(...m.map((x) => x.bic)), raw = m.map((x) => Math.exp(-0.5 * (x.bic - minB))), S = raw.reduce((a, b) => a + b, 0);
    m.forEach((x, i) => assert.ok(Math.abs(x.weight - raw[i] / S) < 1e-12));
    const th = m.reduce((a, x) => a + x.weight * x.theta, 0), v = m.reduce((a, x) => a + x.weight * (x.se ** 2 + (x.theta - th) ** 2), 0);
    assert.ok(Math.abs(r.theta - th) < 1e-12 && Math.abs(r.se - Math.sqrt(v)) < 1e-12);
    assert.ok(Math.abs(r.pEffect - m.filter((x) => x.hasEffect).reduce((a, x) => a + x.weight, 0)) < 1e-12);
  }
});

// ---------- TSA ----------
const s = cases.tsa.studies, studies = s.yi.map((yi, i) => ({ yi, vi: s.vi[i], year: s.year[i], n: s.n[i] }));
// gsDesign sfLDOF: alpha(t) = 2 (1 - Phi(z_{alpha/2} / sqrt(t))), one-sided alpha = 0.025 per side
const sfLDOF = (a, t) => 2 * G.pnormUpper(-G.qnormLower(a / 2) / Math.sqrt(Math.min(t, 1)));

test('first look is the exact normal quantile of its Lan-DeMets spend (not z/sqrt(t))', () => {
  for (const delta of [null, 0.1, 0.4]) {
    const r = page.trialSequentialAnalysis(studies, 0.05, 0.2, delta), t1 = r.cumulative[0].informationFraction;
    const exact = G.qnormUpper(sfLDOF(0.025, t1));
    assert.ok(Math.abs(r.cumulative[0].upperBoundary - exact) < 1e-9, `delta ${delta}: ${r.cumulative[0].upperBoundary} vs ${exact}`);
    assert.ok(r.cumulative[0].upperBoundary > Z975 / Math.sqrt(t1) - 1e-12 || t1 >= 1);
  }
});

test('two-look design: crossing probability under H0 is alpha to 1e-7, the old boundary is not', () => {
  const t1 = 0.5, G2 = G.efficacyBounds({ timing: [t1, 1], alpha: 0.025 }).bound;
  const phi = (x) => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
  const pcross = (b1, b2) => {             // P(|Z1| > b1) + P(|Z1| <= b1, |Z2| > b2), Z2 | Z1 ~ N(Z1 sqrt(t1), 1 - t1)
    let tot = 2 * G.pnormUpper(b1); const n = 20000, h = 2 * b1 / n; let acc = 0;
    for (let i = 0; i <= n; i++) { const z = -b1 + i * h, wq = (i === 0 || i === n) ? 1 : (i % 2 ? 4 : 2), m = z * Math.sqrt(t1), sd = Math.sqrt(1 - t1);
      acc += wq * phi(z) * (G.pnormUpper((b2 - m) / sd) + G.pnormLower((-b2 - m) / sd)); }
    return tot + acc * h / 3;
  };
  assert.ok(Math.abs(pcross(G2[0], G2[1]) - 0.05) < 1e-7, `calibrated: ${pcross(G2[0], G2[1])}`);
  const old = pcross(Z975 / Math.sqrt(t1), Z975);
  assert.ok(Math.abs(old - 0.05) > 0.001, `the old boundary spends ${old}, not 0.05`);
});

test('page TSA uses the calibrated boundaries: final look at fraction 1 is above 1.96 and the schedule is the page\'s own', () => {
  const r = page.trialSequentialAnalysis(studies, 0.05, 0.2, null), c = r.cumulative;
  const grid = [...new Set(c.map((x) => x.informationFraction))];
  const ref = G.efficacyBounds({ timing: grid, alpha: 0.025 }).bound;
  c.forEach((x) => assert.ok(Math.abs(x.upperBoundary - ref[grid.indexOf(x.informationFraction)]) < 1e-9));
  assert.ok(c[c.length - 1].informationFraction === 1 && c[c.length - 1].upperBoundary > Z975 + 0.01);
  assert.equal(c.at(-1).upperBoundary, c.at(-2).upperBoundary, 'looks past the required information size reuse the fraction-1 boundary');
  c.forEach((x) => assert.equal(x.lowerBoundary, -x.upperBoundary));
  assert.match(r.boundaryMethod, /Lan-DeMets/);
});

test('the engine embedded in the page is byte-identical to shared/gsdesign.js', () => {
  const shared = fs.readFileSync(path.join(__dirname, '..', '..', 'shared', 'gsdesign.js'), 'utf8').trimEnd();
  for (const f of [P.BUNDLE, P.APP]) assert.equal(P.embeddedEngine(f).trimEnd(), shared, f);
});

test('app.js carries the same fixes as the bundle', () => {
  const a = P.loadFrom(P.APP, ['robustBayesianMA', 'trialSequentialAnalysis'], ['robustBayesianMA', 'trialSequentialAnalysis']);
  const d = cases.bic.heterogeneous, x = page.robustBayesianMA(d.yi, d.vi), y = a.robustBayesianMA(d.yi, d.vi);
  // app.js is an older build with its own maximum-likelihood tau2 solver (agrees to 1e-9, not bit-for-bit)
  [['theta'], ['se'], ['pEffect'], ['bf10']].forEach(([f]) => assert.ok(Math.abs(y[f] - x[f]) < 1e-7 * Math.max(1, Math.abs(x[f])), f));
  assert.deepEqual(a.trialSequentialAnalysis(studies, 0.05, 0.2, null).cumulative.map((q) => q.upperBoundary),
    page.trialSequentialAnalysis(studies, 0.05, 0.2, null).cumulative.map((q) => q.upperBoundary));
});
