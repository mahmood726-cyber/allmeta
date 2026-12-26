// HTA Pro network meta-regression (NetworkMetaAnalysis.runNetworkMetaRegression) against metafor
// (hta-nmr-r-validation.R -> .json): 80 networks of two-arm studies, common and treatment-specific
// treatment-by-covariate interactions, covariates on five scales, default and given centring values,
// some with no residual degrees of freedom.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE, readFixture, relDiff } from './_hta_load.mjs';

const AlmTail = createRequire(import.meta.url)('../../../../shared/upper-tail.js');
const { NetworkMetaAnalysis } = loadHTA([...CORE, 'engine/nma.js'], ['NetworkMetaAnalysis'], { AlmTail });
const fx = readFixture('hta-nmr-r-validation.json');
function fit(c) {
  const e = new NetworkMetaAnalysis({ method: 'frequentist', model: 'fixed', referenceArm: c.reference });
  e.setData(c.rows, c.type);
  const cov = Object.fromEntries(c.x.map((v, j) => ['S' + (j + 1), v]));
  return e.runNetworkMetaRegression(cov, { interaction: c.interaction, ...(c.centre_given ? { centre: c.centre } : {}) });
}

test('fixture: 80 networks, both interaction models', () => {
  assert.equal(fx.cases.length, 80);
  assert.equal(fx.cases.filter(c => c.interaction === 'common').length, 40);
  assert.ok(fx.cases.filter(c => c.df === 0).length >= 5);
});

test('treatment effects, interaction coefficients, SEs and covariance matrix equal metafor', () => {
  let max = 0; const near = (a, b, what, tol = 1e-8) => { const d = relDiff(a, b); max = Math.max(max, d); assert.ok(d <= tol, `${what}: page ${a} R ${b} (rel ${d.toExponential(2)})`); };
  for (const c of fx.cases) {
    const r = fit(c), nT = c.treatments.length;
    assert.equal(r.reference, c.reference);
    near(r.centre, c.centre, `${c.id} centring value`, 1e-13);
    const est = (mine, theirs, se, what) => { const d = Math.abs(mine - theirs) / se; max = Math.max(max, d); assert.ok(d <= 1e-8, `${what}: page ${mine} R ${theirs} (${d.toExponential(2)} SE)`); };
    c.treatments.forEach((t, j) => { const f = r.effects.find(q => q.treatment === t); est(f.mean, c.d[j], c.d_se[j], `${c.id} effect ${t}`); near(f.se, c.d_se[j], `${c.id} SE ${t}`); assert.ok(Math.abs(f.pValue - c.pval[j]) <= 1e-9, `${c.id} p ${t}`); });
    c.beta.forEach((b, j) => { const f = c.interaction === 'common' ? r.interactions[0] : r.interactions.find(q => q.treatment === c.treatments[j]); est(f.mean, b, c.beta_se[j], `${c.id} interaction ${j}`); near(f.se, c.beta_se[j], `${c.id} interaction SE ${j}`); assert.ok(Math.abs(f.pValue - c.pval[nT + j]) <= 1e-9, `${c.id} interaction p ${j}`); });
    // covariance matrix in the page's coefficient order (its treatments, then interactions)
    const order = [...r.effects.map(f => c.treatments.indexOf(f.treatment)), ...(c.interaction === 'common' ? [nT] : r.interactions.map(f => nT + c.treatments.indexOf(f.treatment)))];
    order.forEach((a, i) => order.forEach((b, j) => { const scale = Math.sqrt(c.vcov[a][a] * c.vcov[b][b]); assert.ok(Math.abs(r.varCov[i][j] - c.vcov[a][b]) <= 1e-8 * scale, `${c.id} vcov[${i}][${j}]`); }));
  }
  console.log('meta-regression coefficients: max difference (in SEs for estimates, relative for SEs)', max);
});

test('residual Q, the interaction test and effects at another covariate value equal metafor', () => {
  let max = 0; const near = (a, b, what, tol = 1e-8) => { const d = relDiff(a, b); max = Math.max(max, d); assert.ok(d <= tol, `${what}: page ${a} R ${b} (rel ${d.toExponential(2)})`); };
  for (const c of fx.cases) {
    const r = fit(c);
    assert.equal(r.df, c.df, `${c.id} df`);
    if (c.df > 0) { near(r.Q, c.QE, `${c.id} residual Q`, 1e-7); assert.ok(Math.abs(r.pValueQ - c.QEp) <= 1e-9, `${c.id} residual Q p`); }
    else { assert.ok(Math.abs(r.Q) <= 1e-8, `${c.id}: Q with no residual df = ${r.Q}`); assert.equal(r.pValueQ, 1); }
    near(r.QM, c.QM, `${c.id} interaction chi-square`, 1e-7); assert.ok(Math.abs(r.pValueQM - c.QMp) <= 1e-9, `${c.id} interaction p`);
    const at = r.effectsAt(c.x0);
    c.treatments.forEach((t, j) => {
      const f = at.find(q => q.treatment === t); near(f.se, c.at_se[j], `${c.id} SE at x0`);
      // estimates and limits can sit near zero, so they are compared on the scale of the SE
      for (const [mine, theirs, what] of [[f.mean, c.at[j], 'effect'], [f.ci_lower, c.at_lo[j], 'lower limit'], [f.ci_upper, c.at_hi[j], 'upper limit']])
        assert.ok(Math.abs(mine - theirs) <= 1e-8 * c.at_se[j], `${c.id} ${what} of ${t} at x0: page ${mine} R ${theirs}`);
    });
  }
  console.log('Q, interaction test, effects at x0: max rel diff', max);
});

test('inputs that cannot be fitted are refused with a reason', () => {
  const rows = [['S1', 'A', 'B'], ['S2', 'A', 'B'], ['S3', 'A', 'C'], ['S4', 'B', 'C']].flatMap(([s, a, b], i) => [
    { study: s, treatment: a, n: 100, events: 20 + i }, { study: s, treatment: b, n: 100, events: 30 + 2 * i }]);
  const make = () => { const e = new NetworkMetaAnalysis({ method: 'frequentist', model: 'fixed', referenceArm: 'A' }); e.setData(rows, 'binary'); return e; };
  assert.throws(() => make().runNetworkMetaRegression({ S1: 1, S2: 1, S3: 1, S4: 1 }), /does not vary/);
  assert.throws(() => make().runNetworkMetaRegression({ S1: 1, S2: 2, S3: 3 }), /Study S4: covariate/);
  // treatment C appears in one study only: its own interaction cannot be separated from its effect
  const lone = [['S1', 'A', 'B'], ['S2', 'A', 'B'], ['S3', 'A', 'C'], ['S4', 'A', 'B']].flatMap(([s, a, b2], i) => [
    { study: s, treatment: a, n: 100, events: 20 + i }, { study: s, treatment: b2, n: 100, events: 30 + 2 * i }]);
  const e2 = new NetworkMetaAnalysis({ method: 'frequentist', model: 'fixed', referenceArm: 'A' }); e2.setData(lone, 'binary');
  assert.throws(() => e2.runNetworkMetaRegression({ S1: 1, S2: 2, S3: 3, S4: 4 }, { interaction: 'treatment' }), /not estimable/);
  assert.throws(() => make().runNetworkMetaRegression({ S1: 1, S2: 2, S3: 3, S4: 4 }, { interaction: 'treatment', centre: NaN }), /centre/);
  assert.throws(() => make().runNetworkMetaRegression({ S1: 1, S2: 2, S3: 3, S4: 4 }, { interaction: 'other' }), /interaction must be/);
  const three = [...rows, { study: 'S5', treatment: 'A', n: 50, events: 5 }, { study: 'S5', treatment: 'B', n: 50, events: 9 }, { study: 'S5', treatment: 'C', n: 50, events: 7 }];
  const e = new NetworkMetaAnalysis({ method: 'frequentist', model: 'fixed', referenceArm: 'A' }); e.setData(three, 'binary');
  assert.throws(() => e.runNetworkMetaRegression({ S1: 1, S2: 2, S3: 3, S4: 4, S5: 5 }), /two-arm/);
  const ok = make().runNetworkMetaRegression({ S1: 1, S2: 2, S3: 3, S4: 4 });
  assert.equal(ok.interactions.length, 1); assert.equal(ok.df, 1);
});
