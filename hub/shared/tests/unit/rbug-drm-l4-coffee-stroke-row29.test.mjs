// dosresmeta fault register, lane l4, I026: coffee_stroke row 29 (Lopez-Garcia 2009, 5 to 7 cups per week).
//
// dosresmeta 2.2.0 ships rr 0.88, lb 0.77, ub 0.81 and se 0.01291956 = (log 0.81 - log 0.77) / (2 * 1.96).
// The upper limit is below the estimate. The published interval is 0.77 to 1.02 (PubMed 19221216, abstract,
// doi:10.1161/CIRCULATIONAHA.108.826164; read on 24 Dec 2026), which gives se 0.0717277.
//
// allmeta holds this row only in frozen validation fixtures (dose-response-ma/validate/corpus/reference.json,
// hash-pinned in MANIFEST.json; hub/shared/tests/_dr_parity_fixture.json; validate/fracpol-reference.json).
// No page offers coffee_stroke as an example. The fixtures are NOT edited: they record what dosresmeta gives on
// the data it ships. This file documents, on the shipped engine, what the row does to the result.
//
// R values below: dosresmeta 2.2.0, mixmeta 1.2.2, R 4.5.1 (webR), scripts a4_r.R and a7_indep.R in the lane
// evidence folder. The independent-covariance fixed-effect values were also computed by hand in base R
// (per-study weighted least squares, inverse-variance pooling) and agree to 12 digits.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const ctx = vm.createContext({});
vm.runInContext(readFileSync(new URL('shared/dose-response.js', root), 'utf8'), ctx);
const DR = ctx.AlmDoseResponse;
const corpus = JSON.parse(readFileSync(new URL('dose-response-ma/validate/corpus/reference.json', root), 'utf8'));
const cs = corpus.datasets.find((d) => d.dataset === 'coffee_stroke');
const studiesOf = (rows) => { const by = new Map(); for (const r of rows) { if (!by.has(r.id)) by.set(r.id, { id: r.id, rows: [], mod: r.mod }); by.get(r.id).rows.push(r); } return [...by.values()]; };
const Z = 1.959963984540054;
const SE_PUBLISHED = (Math.log(1.02) - Math.log(0.77)) / (2 * Z);
const ROW = 28; // row 29, counted from 1
const shipped = studiesOf(cs.rows);
const corrected = studiesOf(cs.rows.map((r, i) => (i === ROW ? { ...r, se: SE_PUBLISHED } : r)));
const fit = (st, o) => { const r = DR.fitDR(st, { model: 'linear', proc: '2stage', ...o }); assert.equal(r.ok, true, r.error); return r; };
const se = (r) => Math.sqrt(r.vcov[0][0]);
const i2 = (r) => Math.max(0, 1 - r.qtest.df[0] / r.qtest.Q[0]);
const near = (a, b, tol, label) => assert.ok(Math.abs(a - b) <= tol, `${label}: ${a} against ${b} (tolerance ${tol})`);

test('I026: the frozen corpus still holds the row as dosresmeta ships it, and that row contradicts itself', () => {
  const r = cs.rows[ROW];
  assert.equal(r.id, '7'); assert.equal(r.dose, 1.48); assert.equal(r.cases, 802); assert.equal(r.n, 586501);
  near(Math.exp(r.logrr), 0.88, 5e-7, 'relative risk');
  near(r.se, 0.01291956, 5e-9, 'shipped SE');
  // The shipped SE is the one implied by limits 0.77 and 0.81; 0.81 is below the estimate 0.88.
  near(r.se, (Math.log(0.81) - Math.log(0.77)) / (2 * Z), 5e-9, 'SE implied by 0.77 to 0.81');
  assert.ok(0.81 < Math.exp(r.logrr));
  near(SE_PUBLISHED, 0.0717276934, 5e-10, 'SE implied by the published 0.77 to 1.02');
  // The other three non-reference rows of the study match the published abstract: 0.98, 0.81, 0.80.
  assert.deepEqual(cs.rows.filter((x) => x.id === '7' && x.se).map((x) => +Math.exp(x.logrr).toFixed(2)), [0.98, 0.88, 0.81, 0.80]);
});

test('I026: independent covariance, shipped and corrected row, equal R and the hand calculation', () => {
  // Independent covariance does not use the Greenland-Longnecker or Hamling reconstruction, so these numbers do
  // not depend on register I001 or I002.
  const R = {
    shipped: { fixed: [-0.0448447053258, 0.00418981933316], reml: [-0.031641885144, 0.0126800041094, 0.00128874779674], Q: 67.8054982 },
    corrected: { fixed: [-0.0329331772167, 0.00475285644451], reml: [-0.0287166965388, 0.0113466044183, 0.00090832933734], Q: 41.74261673 },
  };
  for (const [name, st] of [['shipped', shipped], ['corrected', corrected]]) {
    const f = fit(st, { covariance: 'indep', method: 'fixed' }), m = fit(st, { covariance: 'indep', method: 'reml' });
    near(f.coef[0], R[name].fixed[0], 1e-6 * R[name].fixed[1], name + ' fixed slope');
    near(se(f), R[name].fixed[1], 1e-6 * R[name].fixed[1], name + ' fixed SE');
    near(f.qtest.Q[0], R[name].Q, 1e-7 * R[name].Q, name + ' Q');
    assert.equal(f.qtest.df[0], 15);
    near(m.coef[0], R[name].reml[0], 1e-3 * R[name].reml[1], name + ' REML slope');
    near(se(m), R[name].reml[1], 1e-3 * R[name].reml[1], name + ' REML SE');
    near(m.Psi[0][0], R[name].reml[2], 1e-3 * R[name].reml[2], name + ' tau2');
  }
});

test('I026: Greenland-Longnecker covariance (the corpus setting): one upper limit moves the pooled slope by 4.7 SE', () => {
  // R, shipped row:   fixed -0.0435356661 (SE 0.00444677035), Q 75.8538789, I2 80.2%; REML -0.0215481128 (0.01283740473)
  // R, published row: fixed -0.0225282024 (SE 0.00529886432), Q 26.5137471, I2 43.4%; REML -0.0171007761 (0.00909387264)
  // coffee_stroke has 4 cumulative-incidence studies, so these Greenland-Longnecker numbers sit in the regime of
  // register I002 (ported verbatim today). The exact formula moves the fixed slope by 0.18% (0.017 SE), hence the
  // 0.05 SE tolerance here: the test holds before and after a decision on I002.
  const a = fit(shipped, { covariance: 'gl', method: 'fixed' }), b = fit(corrected, { covariance: 'gl', method: 'fixed' });
  near(a.coef[0], -0.0435356661, 0.05 * 0.00444677035, 'shipped fixed slope');
  near(b.coef[0], -0.0225282024, 0.05 * 0.00529886432, 'corrected fixed slope');
  near(a.qtest.Q[0], 75.8538789, 0.5, 'shipped Q'); near(b.qtest.Q[0], 26.5137471, 0.5, 'corrected Q');
  near(i2(a), 0.8023, 0.005, 'shipped I2'); near(i2(b), 0.4343, 0.01, 'corrected I2');
  near(Math.exp(3 * a.coef[0]), 0.8776, 0.001, 'shipped RR per 3 cups'); near(Math.exp(3 * b.coef[0]), 0.9346, 0.001, 'corrected RR per 3 cups');
  assert.ok(Math.abs(b.coef[0] - a.coef[0]) / se(a) > 4.5, 'the fixed-effect slope moves by more than 4.5 of its shipped SE');
  const c = fit(shipped, { covariance: 'gl', method: 'reml' }), d = fit(corrected, { covariance: 'gl', method: 'reml' });
  near(c.coef[0], -0.0215481128, 0.05 * 0.01283740473, 'shipped REML slope');
  near(d.coef[0], -0.0171007761, 0.05 * 0.00909387264, 'corrected REML slope');
  near(se(c), 0.01283740473, 0.02 * 0.01283740473, 'shipped REML SE'); near(se(d), 0.00909387264, 0.02 * 0.00909387264, 'corrected REML SE');
  near(c.Psi[0][0], 0.001201312902, 0.03 * 0.001201312902, 'shipped tau2'); near(d.Psi[0][0], 0.000349374286, 0.03 * 0.000349374286, 'corrected tau2');
  // The study's own slope: -0.0870 (SE 0.0075) as shipped, -0.0547 (SE 0.0182) with the published limit.
  const pa = a.perStudy.find((p) => p.id === '7'), pb = b.perStudy.find((p) => p.id === '7');
  near(pa.beta[0], -0.087015829, 1e-6, 'study 7 slope, shipped'); near(Math.sqrt(pa.cov[0][0]), 0.007456854, 1e-6, 'study 7 SE, shipped');
  near(pb.beta[0], -0.054690776, 1e-6, 'study 7 slope, corrected'); near(Math.sqrt(pb.cov[0][0]), 0.018175309, 1e-6, 'study 7 SE, corrected');
});

test('I026: the pinned corpus reference is the shipped-row result, and every fitted coffee_stroke combination moves', () => {
  const ref = cs.fits.find((f) => f.model === 'linear' && f.covariance === 'gl' && f.proc === '2stage' && f.method === 'fixed');
  near(ref.coef[0], -0.0435356661, 1e-9, 'corpus reference, fixed slope');
  near(ref.qtest.Q[0], 75.8538789, 1e-6, 'corpus reference, Q');
  const optsOf = (f) => ({ model: f.model.startsWith('rcs') ? 'rcs' : f.model, knots: f.model.startsWith('rcs') ? +f.model.slice(3) : undefined,
    covariance: f.covariance, proc: f.proc, method: f.method, mod: !!f.mod });
  let fitted = 0, moved = 0, largest = 0;
  for (const f of cs.fits) {
    const a = DR.fitDR(shipped, optsOf(f)), b = DR.fitDR(corrected, optsOf(f));
    assert.equal(a.ok, f.ok, 'the shipped row is fitted or refused as in the reference');
    assert.equal(b.ok, a.ok, 'the correction does not change which combinations can be fitted');
    if (!a.ok) continue;
    fitted++;
    const shift = Math.max(...a.coef.map((c, i) => Math.abs(b.coef[i] - c) / Math.sqrt(a.vcov[i][i])));
    if (shift > 0.01) moved++;
    largest = Math.max(largest, shift);
  }
  assert.equal(cs.fits.length, 47); assert.equal(fitted, 38);
  assert.equal(moved, 38, 'all 38 fitted combinations move by more than 0.01 SE');
  assert.ok(largest > 4.5 && largest < 5, `largest shift ${largest} SE`);
});

test('I026: no page example carries coffee_stroke (the page example is alcohol_cvd)', () => {
  const page = readFileSync(new URL('dose-response-ma/index.html', root), 'utf8');
  assert.ok(!/coffee_stroke|Lopez-Garcia/i.test(page));
  assert.match(page, /dosresmeta::alcohol_cvd/);
});
