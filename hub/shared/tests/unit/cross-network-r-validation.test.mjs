// cross-network (shared/cross-network-synthesis.js) against R. Fixture: cross-network-r-validation.json, written by
// cross-network-r-validation.R: 240 seeded contrasts (0-6 RCTs, 0-4 IPD rows, 0-5 observational rows; effects of
// order 1e-6, 1 and 1e8; rows in any order). There is no R package for this estimator; the reference is an independent
// R implementation of the stated model built from metafor (rma DL / FE) with the synthesis variance obtained as
// a' Var(y) a from the estimator applied to unit vectors, plus metafor's design-offset meta-regression as a check.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const X = require('../../../../shared/cross-network-synthesis.js');
const FX = JSON.parse(readFileSync(new URL('./cross-network-r-validation.json', import.meta.url), 'utf8'));
const TOL = 1e-8;
const stats = {};
const bump = (k, v) => { if (!(stats[k] >= v)) stats[k] = v; };

function fitCase(c) {
  const rows = c.yi.map((y, i) => ({ contrast: 'T', yi: y, vi: c.vi[i], design: c.design[i] }));
  return X.fit(rows).contrasts.T;
}
// difference relative to the size of the data: estimates on the scale s, variances on s^2
const dEst = (a, b, c) => Math.abs(a - b) / Math.max(Math.abs(b), c.scale * 1e-3);
const dVar = (a, b, c) => Math.abs(a - b) / Math.max(Math.abs(b), c.scale * c.scale * 1e-6);

test('cross-network fixture', () => {
  assert.equal(FX.cases.length, 240);
  assert.match(FX.metafor, /^\d/);
});

test('cross-network: anchor, offsets, bias variances and synthesis equal the R reference', () => {
  let nS2 = 0;
  for (const c of FX.cases) {
    const r = fitCase(c);
    assert.equal(r.k_rct, c.k_rct, c.id);
    if (c.k_rct === 0) {
      assert.ok(Number.isNaN(r.mu_anchor), c.id);
      for (const k of ['mu_synthesis', 'se_synthesis']) { const d = dEst(r[k], c[k], c); bump(k, d); assert.ok(d < TOL, `${c.id} ${k} ${r[k]} vs ${c[k]}`); }
      continue;
    }
    for (const k of ['mu_anchor', 'se_anchor', 'delta_ipd', 'delta_obs', 'mu_synthesis', 'se_synthesis']) {
      const d = dEst(r[k], c[k], c); bump(k, d);
      assert.ok(d < TOL, `${c.id} ${k}: page ${r[k]} vs R ${c[k]}`);
    }
    for (const k of ['tau2_rct', 'sigma2_ipd', 'sigma2_obs']) {
      const d = dVar(r[k], c[k], c); bump(k, d);
      assert.ok(d < TOL, `${c.id} ${k}: page ${r[k]} vs R ${c[k]}`);
    }
    if (c.sigma2_ipd > 0 || c.sigma2_obs > 0) nS2++;
    if (c.pi_lo === null) { assert.equal(r.pi_lo, null, c.id); }
    else for (const k of ['pi_lo', 'pi_hi']) { const d = dEst(r[k], c[k], c); bump('pi', d); assert.ok(d < 1e-7, `${c.id} ${k}: ${r[k]} vs ${c[k]}`); }
    assert.ok(r.se_synthesis >= r.se_anchor * (1 - 1e-12), `${c.id}: synthesis more precise than the anchor`);
  }
  assert.ok(nS2 > 60, 'cases with a positive bias variance: ' + nS2);
});

test('cross-network: with no bias variance the synthesis is metafor\'s design-offset meta-regression', () => {
  let n = 0;
  for (const c of FX.cases) {
    if (!c.gls || c.k_rct === 0) continue;
    const r = fitCase(c);
    // the GLS intercept is always the anchor
    assert.ok(dEst(r.mu_anchor, c.gls.mu, c) < TOL && dEst(r.se_anchor, c.gls.se, c) < TOL, `${c.id} anchor vs GLS`);
    if (c.sigma2_ipd === 0 && c.sigma2_obs === 0) {
      n++;
      const d = Math.max(dEst(r.mu_synthesis, c.gls.mu, c), dEst(r.se_synthesis, c.gls.se, c)); bump('gls', d);
      assert.ok(d < TOL, `${c.id}: synthesis ${r.mu_synthesis} (${r.se_synthesis}) vs rma ${c.gls.mu} (${c.gls.se})`);
    }
  }
  assert.ok(n > 40, String(n));
});

test('cross-network: largest differences (printed for the record)', () => {
  console.log('cross-network max relative differences vs R:', JSON.stringify(stats));
});

// Fault found by this comparison (cases at scale 1e8): the bias variance was set to 0 whenever its DL denominator was
// below the absolute number 1e-12, i.e. whenever the variances were large. Fails on main before the fix.
test('cross-network: the bias variance scales with the data (was 0 for effects of order 1e8)', () => {
  const base = [[-0.30, 0.020, 'rct'], [-0.28, 0.025, 'rct'], [-0.32, 0.018, 'rct'],
    [-0.20, 0.010, 'obs'], [-0.90, 0.010, 'obs'], [-0.55, 0.012, 'obs'], [-0.70, 0.010, 'obs'],
    [-0.10, 0.010, 'ipd'], [-0.60, 0.012, 'ipd'], [-0.35, 0.010, 'ipd']];
  const fitAt = s => X.fit(base.map(([y, v, design]) => ({ contrast: 'T', yi: y * s, vi: v * s * s, design }))).contrasts.T;
  const a = fitAt(1), b = fitAt(1e8);
  assert.ok(a.sigma2_obs > 0 && a.sigma2_ipd > 0);
  for (const k of ['sigma2_obs', 'sigma2_ipd']) assert.ok(Math.abs(b[k] / 1e16 - a[k]) < 1e-9 * a[k], `${k}: ${b[k] / 1e16} vs ${a[k]}`);
  for (const k of ['mu_synthesis', 'se_synthesis']) assert.ok(Math.abs(b[k] / 1e8 - a[k]) < 1e-9 * Math.abs(a[k]), `${k}: ${b[k] / 1e8} vs ${a[k]}`);
});
