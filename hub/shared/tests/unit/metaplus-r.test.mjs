// shared/metaplus.js against the real CRAN package metaplus 1.0-10 (saved runs in
// metaplus-ma/validate/metaplus-reference.json: 3 random-effect types on each data set, with the
// profile-likelihood z values R computed on its own grid). The engine maximises from several
// starting values and keeps the best, so it must reach at least R's log-likelihood; where R stops
// below the maximum the case is listed as an R fault, not compared on the estimates.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../../../../shared/metaplus.js');
const ref = JSON.parse(readFileSync(new URL('../../../../metaplus-ma/validate/metaplus-reference.json', import.meta.url), 'utf8'));
const mods = r => (r.mods ? [r.mods] : null);
const fits = new Map();
const mine = r => { const k = r.case + '/' + r.random; if (!fits.has(k)) fits.set(k, M.fit(r.yi, r.sei, { random: r.random, X: mods(r) })); return fits.get(k); };
const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));
const rrow = (r, i) => r.results.slice(i * 4, i * 4 + 4); // est, lb, ub, p

test('reference has the three models on every data set', () => {
  assert.ok(ref.fits.length >= 30);
  for (const r of ref.fits) assert.ok(['normal', 't-dist', 'mixture'].includes(r.random));
});

test('log-likelihood is never below R and equals R where R reaches the maximum', () => {
  const rFaults = [];
  for (const r of ref.fits) {
    const m = mine(r);
    assert.ok(m.ll >= r.ll - 1e-7, `${r.case}/${r.random}: ours ${m.ll} below R ${r.ll}`);
    if (m.ll > r.ll + 1e-6) rFaults.push(`${r.case}/${r.random} ${(m.ll - r.ll).toExponential(2)}`);
  }
  console.log('R stops below the maximum (logLik gap):', rFaults.join('; ') || 'none');
});

test('AIC and BIC follow from the log-likelihood as R reports them', () => {
  for (const r of ref.fits) {
    const m = mine(r), npar = r.coef.length;
    assert.equal(m.npar, npar, `${r.case}/${r.random} parameter count`);
    assert.ok(Math.abs((-2 * r.ll + 2 * npar) - r.AIC) < 1e-9);
    assert.ok(Math.abs((-2 * r.ll + Math.log(r.yi.length) * npar) - r.BIC) < 1e-9);
    assert.ok(Math.abs(m.AIC - (-2 * m.ll + 2 * npar)) < 1e-9);
    assert.ok(Math.abs(m.BIC - (-2 * m.ll + Math.log(r.yi.length) * npar)) < 1e-9);
    if (Math.abs(m.ll - r.ll) < 1e-7) {
      assert.ok(Math.abs(m.AIC - r.AIC) < 2e-7);
      assert.ok(Math.abs(m.BIC - r.BIC) < 2e-7);
    }
  }
});

test('estimates, profile intervals and p values equal R where R reaches the same maximum', () => {
  let n = 0, pEqual = 0, ciEqual = 0; const pRFault = [], ciRFault = [];
  for (const r of ref.fits) {
    const m = mine(r);
    if (Math.abs(m.ll - r.ll) > 1e-6) continue;
    if (r.random === 't-dist' && !['out1', 'out2'].includes(r.case)) continue; // t intervals take seconds each; two data sets suffice here
    const a = M.analyse(r.yi, r.sei, { random: r.random, X: mods(r) });
    const row = rrow(r, 0), est = a.rows[0];
    const se = (est.ub - est.lb) / 3.92;
    assert.ok(Math.abs(est.est - row[0]) < 2e-3 * se + 1e-6, `${r.case}/${r.random} mean ${est.est} vs ${row[0]}`);
    // R's fit with the mean fixed at 0 can stop at a lower maximum, which makes its chi-square too large and its p too small
    if (Math.abs(est.p - row[3]) < 2e-3 * Math.max(row[3], 0.01) + 1e-4) pEqual++;
    else { assert.ok(est.p > row[3], `${r.case}/${r.random} p ${est.p} vs ${row[3]}`); pRFault.push(`${r.case}/${r.random} ${row[3].toPrecision(3)} vs ${est.p.toPrecision(3)}`); }
    // R builds the interval by interpolating a coarse grid of its own profile fits: close to the exact limit
    // when those fits reach the maximum; when one stops at a lower maximum R's limit is too narrow, never wider
    const agree = Math.abs(est.lb - row[1]) < 0.05 * se && Math.abs(est.ub - row[2]) < 0.05 * se;
    if (agree) ciEqual++;
    else { assert.ok(est.lb <= row[1] + 0.05 * se && est.ub >= row[2] - 0.05 * se, `${r.case}/${r.random} CI ${est.lb},${est.ub} vs R ${row[1]},${row[2]}`); ciRFault.push(`${r.case}/${r.random}`); }
    n++;
  }
  assert.ok(n >= 15, 'compared ' + n);
  assert.ok(ciEqual >= n - 4, `intervals equal R in ${ciEqual} of ${n}`);
  console.log('R interval too narrow (its profile fits stop below the maximum):', ciRFault.join('; ') || 'none');
  assert.ok(pEqual >= n - 3, `p values equal R in ${pEqual} of ${n}`);
  console.log('R p value too small (null fit stops below the maximum):', pRFault.join('; ') || 'none');
});

test('the profile deviance at R\'s own grid points matches the z values R saved', () => {
  let n = 0, near = 0; const rLow = [];
  for (const r of ref.fits) {
    const m = mine(r);
    if (Math.abs(m.ll - r.ll) > 1e-6) continue; // R's z are relative to its own (lower) maximum
    for (let g = 0; g < r.profile_mu.length; g += (r.random === 't-dist' ? 6 : 3)) {
      const dev = 2 * (m.ll - M.profileLL(m, 0, r.profile_mu[g]).ll), zr = r.profile_z[g] * r.profile_z[g];
      assert.ok(dev <= zr + 1e-4, `${r.case}/${r.random} grid ${g}: ours ${dev} above R ${zr}`); // we maximise at least as well
      if (Math.abs(dev - zr) / Math.max(1, zr) < 2e-3) near++; else rLow.push(`${r.case}/${r.random} mu ${r.profile_mu[g].toFixed(3)} ${zr.toFixed(3)} vs ${dev.toFixed(3)}`); n++;
    }
  }
  assert.ok(n > 30); assert.ok(near >= 0.9 * n, `${near} of ${n} grid points agree with R`);
  console.log('R profile deviance too high (its fit at that mean stops below the maximum):', rLow.join('; ') || 'none');
});

test('mixture outlier probabilities equal R where the mixture is identified and both reach the same fit', () => {
  let n = 0;
  for (const r of ref.fits.filter(f => f.random === 'mixture' && !f.mods)) {
    const m = mine(r);
    if (Math.abs(m.ll - r.ll) > 1e-6) continue;
    const same = Math.abs(m.tau2 - r.coef[1]) < 1e-3 * Math.max(1, r.coef[1]) && Math.abs(m.tau2out - r.coef[2]) < 1e-3 * Math.max(1, r.coef[2]);
    if (!same || m.tau2out < 2 * Math.max(m.tau2, 1e-3)) continue; // components not separated: the outlier label is arbitrary
    const p = M.outlierProb(m), rp = r.outlier;
    p.forEach((v, i) => assert.ok(Math.abs(v - rp[i]) < 2e-3, `${r.case} study ${i}: ${v} vs ${rp[i]}`));
    n++;
  }
  assert.ok(n >= 3, 'compared ' + n);
});

test('pc2 round 5: bootstrap seed 0 is its own seed, not seed 1', () => {
  const y = [0.1, 0.3, 0.5, -0.2, 0.45, 1.9, 0.25, 0.35], se = [0.2, 0.15, 0.25, 0.3, 0.2, 0.2, 0.18, 0.22];
  const m = M.fit(y, se, { random: 'mixture' });
  const draw = seed => { const t = M.outlierTester(m, seed), o = []; for (let i = 0; i < 40; i++) o.push(t.simulate()); return JSON.stringify(o); };
  assert.notEqual(draw(0), draw(1));
  assert.equal(draw(0), draw(0));
});
