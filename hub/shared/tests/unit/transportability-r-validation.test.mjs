// transportability vs R, package results only: metafor::rma(mods = ~ x, method = "PM") and
// predict() (transportability-r-validation.R -> .json; R 4.5.1, metafor 4.8-0). The page's
// Knapp-Hartung interval with the scale factor floored at 1 is metafor's test = "knha" when its
// factor s2w >= 1 and test = "t" otherwise; the reference takes the fit the floor selects.
// 159 data sets (9 published, 150 simulated; k = 3..48) x 3 targets = 477 transported effects.
// Earlier references for this page wrote the interval out by hand in base R.
//
// Fault found and fixed here: the modifier went into the 2x2 normal equations uncentred, so a
// modifier far from 0 relative to its spread lost digits without any warning (the built-in
// example with 1e7 added to every modifier value and to x*: -1.708 shown instead of -1.738).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const T = require('../../../../shared/transportability-v1.js');
const R = JSON.parse(readFileSync(new URL('./transportability-r-validation.json', import.meta.url), 'utf8'));
const studies = (c, off = 0) => c.yi.map((y, i) => ({ est: y, se: c.sei[i], x: c.x[i] + off }));

test('reference: metafor, 159 data sets x 3 targets', () => {
  assert.match(R._reference, /metafor 4\.8/);
  assert.equal(R.cases.length, 159);
  assert.equal(R.cases.reduce((a, c) => a + c.targets.length, 0), 477);
  assert.ok(R.cases.some(c => c.tau2 === 0) && R.cases.some(c => c.tau2 > 0) && R.cases.some(c => c.s2w < 0.9) && R.cases.some(c => c.k === 3));
});

test('tau2, slope (estimate, SE, CI, p), trials\' mean and effect at it = metafor for every data set', () => {
  for (const c of R.cases) {
    const r = T.transport({ studies: studies(c), target: c.targets[0].target });
    assert.ok(r.ok, `${c.id}: ${r.error}`);
    const se = c.slope[1], tag = c.id;
    assert.ok(Math.abs(r.tau2 - c.tau2) <= 1e-8 * Math.max(c.tau2, 1e-6), `${tag} tau2 ${r.tau2} vs ${c.tau2}`);
    assert.ok(Math.abs(r.q - c.q) < 1e-9, `${tag} q ${r.q} vs ${c.q}`);
    [[r.slope.est, 0], [r.slope.se, 1], [r.slope.ciLo, 3], [r.slope.ciHi, 4]].forEach(([v, i]) =>
      assert.ok(Math.abs(v - c.slope[i]) <= 1e-8 * se, `${tag} slope[${i}] ${v} vs ${c.slope[i]}`));
    assert.ok(Math.abs(r.slope.p - c.slope[2]) <= 1e-8 * c.slope[2], `${tag} slope p ${r.slope.p} vs ${c.slope[2]}`);
    assert.ok(Math.abs(r.trialMean - c.xbar) <= 1e-9 * Math.max(1, Math.abs(c.xbar)), `${tag} mean modifier`);
    [r.atTrialMean.est, r.atTrialMean.se, r.atTrialMean.ciLo, r.atTrialMean.ciHi].forEach((v, i) =>
      assert.ok(Math.abs(v - c.at_mean[i]) <= 1e-8 * c.at_mean[1], `${tag} at mean[${i}] ${v} vs ${c.at_mean[i]}`));
  }
});

test('transported effect, SE, CI, shift and sensitivity = predict(metafor fit, newmods = target), 477 targets', () => {
  let n = 0;
  for (const c of R.cases) for (const t of c.targets) {
    const r = T.transport({ studies: studies(c), target: t.target });
    const se = t.transported[1], tag = `${c.id} x*=${t.target}`;
    [r.transported.est, r.transported.se, r.transported.ciLo, r.transported.ciHi].forEach((v, i) =>
      assert.ok(Math.abs(v - t.transported[i]) <= 1e-8 * se, `${tag} transported[${i}] ${v} vs ${t.transported[i]}`));
    assert.ok(Math.abs(r.shift - t.shift) <= 1e-8 * se, `${tag} shift`);
    assert.ok(Math.abs(r.sensitivity.biasToNull - t.bias_to_null) <= 1e-8 * se, `${tag} sensitivity`);
    assert.equal(r.transported.x, t.target);
    n++;
  }
  assert.equal(n, 477);
});

test('a modifier far from 0 (1e7 added to every value and to x*) gives the same answers', () => {
  // The model does not depend on the origin of the modifier, so R's answers at the plain values apply.
  for (const id of ['page example', 'dat.bcg/ablat', 'dat.raudenbush1985/weeks']) {
    const c = R.cases.find(x => x.id === id), t = c.targets[0], off = 1e7;
    const r = T.transport({ studies: studies(c, off), target: t.target + off });
    assert.ok(r.ok, r.error);
    const se = t.transported[1];
    [r.transported.est, r.transported.se, r.transported.ciLo, r.transported.ciHi].forEach((v, i) =>
      assert.ok(Math.abs(v - t.transported[i]) <= 1e-6 * se, `${id} transported[${i}] ${v} vs ${t.transported[i]}`));
    assert.ok(Math.abs(r.slope.est - c.slope[0]) <= 1e-6 * c.slope[1], `${id} slope ${r.slope.est} vs ${c.slope[0]}`);
    assert.ok(Math.abs(r.slope.p - c.slope[2]) <= 1e-6 * c.slope[2], `${id} slope p`);
    assert.ok(Math.abs(r.tau2 - c.tau2) <= 1e-6 * Math.max(c.tau2, 1e-6), `${id} tau2 ${r.tau2} vs ${c.tau2}`);
    assert.ok(Math.abs(r.trialMean - (c.xbar + off)) < 1e-6, `${id} mean modifier ${r.trialMean}`);
    assert.equal(r.transported.x, t.target + off);
  }
});
