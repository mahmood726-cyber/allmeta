// nmi (shared/nmi.js) against R. Fixture: nmi-r-validation.json, written by nmi-r-validation.R.
//
//  "reference"   the authors' own code (NMI_Functions.R of Harari et al. 2023, run unchanged from a local copy:
//                BLUP_impute, NMI_interpolation) on 36 seeded synthetic datasets with 2, 3 and 4 effect modifiers,
//                then the consistency model (common and DL random effects) on the reference's interpolated contrasts:
//                base-R weighted least squares with the generalised DL tau2 on every case, netmeta on every 6th.
//  "independent" the page's default path (one modifier, disjoint subgroups, "independent" covariance): base-R OLS
//                with the sandwich variance, metafor::rma(mods = ~x, method = "FE") for two subgroups, then netmeta.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const NMI = require('../../../../shared/nmi.js');
const FX = JSON.parse(readFileSync(new URL('./nmi-r-validation.json', import.meta.url), 'utf8'));

const rel = (a, b, scale) => Math.abs(a - b) / Math.max(Math.abs(b), scale || 0, 1e-300);
const stats = { blup: 0, teA: 0, seA: 0, nmaA: 0, nmaA_netmeta: 0, teB: 0, seB: 0, covB: 0, mf: 0, nmaB: 0, nmaB_netmeta: 0 };
const bump = (k, v) => { if (v > stats[k]) stats[k] = v; };

function checkNma(fit, nma, key, tol, label) {
  const idx = Object.fromEntries(nma.trts.map((t, i) => [t, i]));
  const which = fit.model === 're' ? 'random' : 'common';
  // scale for near-zero contrasts: the largest |estimate| in the network
  const sc = Math.max(...nma['TE_' + which].flat().map(Math.abs));
  for (const c of fit.contrasts) {
    // page: est = d(to) - d(from); netmeta TE[i][j] = effect of i versus j
    const te = nma['TE_' + which][idx[c.to]][idx[c.from]], se = nma['se_' + which][idx[c.to]][idx[c.from]];
    const d1 = rel(c.est, te, sc), d2 = rel(c.se, se);
    bump(key, Math.max(d1, d2));
    assert.ok(d1 < tol && d2 < tol, `${label} ${c.from}->${c.to} ${which}: est ${c.est} vs ${te}, se ${c.se} vs ${se}`);
  }
  if (nma.netmeta) {                                 // netmeta itself, on the subset of cases it was run for
    const N = nma.netmeta;
    for (const c of fit.contrasts) {
      const te = N['TE_' + which][idx[c.to]][idx[c.from]], se = N['se_' + which][idx[c.to]][idx[c.from]];
      const d = Math.max(rel(c.est, te, sc), rel(c.se, se));
      bump(key + '_netmeta', d); stats.netmetaFits = (stats.netmetaFits || 0) + 1;
      assert.ok(d < tol, `${label} ${c.from}->${c.to} ${which} netmeta: est ${c.est} vs ${te}, se ${c.se} vs ${se}`);
    }
  }
  if (which === 'random') {
    const dt = Math.abs(fit.tau2 - nma.tau2) / Math.max(nma.tau2, sc * sc * 1e-6, 1e-300);
    bump(key, dt);
    assert.ok(dt < tol, `${label} tau2 ${fit.tau2} vs ${nma.tau2}`);
  }
}

test('nmi fixture: versions and counts', () => {
  assert.match(FX.R, /^R version 4\./);
  assert.ok(Array.isArray(FX.reference) && FX.reference.length === 36, 'reference cases (authors\' code) present');
  assert.equal(FX.independent.length, 60);
});

test('nmi: BLUP design equals the authors\' BLUP_impute (aggregate studies)', () => {
  let n = 0;
  for (const c of FX.reference) for (const s of c.studies) {
    if (s.ipd) continue;
    const X = NMI.blupDesign(s.X[0], s.n, c.rho);
    assert.equal(X.length, s.X.length);
    X.forEach((row, i) => row.forEach((v, j) => {
      const d = Math.abs(v - s.X[i][j]); bump('blup', d); n++;
      assert.ok(d < 1e-12, `${c.id} study ${s.study} X[${i}][${j}] ${v} vs ${s.X[i][j]}`);
    }));
  }
  assert.ok(n > 1500, String(n));
});

test('nmi: min-norm interpolation equals the authors\' NMI_interpolation (TE* and SE*)', () => {
  let n = 0, shifted = 0;
  for (const c of FX.reference) for (const s of c.studies) {
    const r = NMI.interpolateStudy({ X: s.X, TE: s.TE, se: s.se }, c.x_target, { cov: 'minnorm' });
    assert.ok(!r.error, `${c.id} study ${s.study}: ${r.error}`);
    if (s.lambda_min <= 0) shifted++;
    const sc = Math.max(...s.TE.map(Math.abs));
    const d1 = rel(r.TE, s.TE_star, sc), d2 = rel(r.se, s.se_star);
    bump('teA', d1); bump('seA', d2); n++;
    assert.ok(d1 < 1e-9, `${c.id} study ${s.study} TE* ${r.TE} vs ${s.TE_star}`);
    assert.ok(d2 < 1e-6, `${c.id} study ${s.study} SE* ${r.se} vs ${s.se_star} (lambda_min ${s.lambda_min})`);
  }
  assert.ok(n >= 200, String(n));
  assert.ok(shifted > 20, 'the eigenvalue-shift branch of the reference is exercised: ' + shifted);
});

test('nmi: end-to-end fit (min-norm) equals the R network fit of the reference\'s interpolated contrasts', () => {
  for (const c of FX.reference) for (const model of ['fe', 're']) {
    const studies = c.studies.map(s => ({ study: 's' + s.study, t1: s.t1, t2: s.t2, X: s.X, TE: s.TE, se: s.se }));
    const f = NMI.fit(studies, c.x_target, { ref: c.nma.trts[0], model, cov: 'minnorm' });
    assert.ok(f.ok, `${c.id}: ${f.error}`);
    checkNma(f, c.nma, 'nmaA', 1e-6, c.id);
  }
});

test('nmi: default path (independent covariance) equals base-R sandwich OLS and metafor FE meta-regression', () => {
  let n = 0, nmf = 0;
  for (const c of FX.independent) for (const s of c.studies) {
    const r = NMI.interpolateStudy({ X: s.x.map(v => [v]), TE: s.TE, se: s.se }, [c.x_target], { cov: 'independent', points: 'subgroups' });
    assert.ok(!r.error, `${c.id} ${s.study}: ${r.error}`);
    const sc = Math.max(...s.TE.map(Math.abs));
    const d1 = rel(r.TE, s.TE_star, sc), d2 = rel(r.se, s.se_star);
    bump('teB', d1); bump('seB', d2); n++;
    assert.ok(d1 < 1e-9 && d2 < 1e-9, `${c.id} ${s.study}: ${r.TE} vs ${s.TE_star}; ${r.se} vs ${s.se_star}`);
    // slope and its variance (shift-invariant; the intercept at x = 0 is ill-conditioned by construction when the
    // modifier is measured far from 0, in R as well, so it is compared through the fitted value above)
    const ds = rel(r.beta[1], s.beta[1], sc), dv = rel(r.cov[1][1], s.cov[1][1]);
    bump('covB', Math.max(ds, dv));
    assert.ok(ds < 1e-7 && dv < 1e-7, `${c.id} ${s.study} slope ${r.beta[1]} vs ${s.beta[1]}; var ${r.cov[1][1]} vs ${s.cov[1][1]}`);
    if (s.metafor) {
      const m1 = rel(r.TE, s.metafor.pred, sc), m2 = rel(r.se, s.metafor.se);
      bump('mf', Math.max(m1, m2)); nmf++;
      assert.ok(m1 < 1e-7 && m2 < 1e-7, `${c.id} ${s.study} metafor ${s.metafor.pred}/${s.metafor.se} vs ${r.TE}/${r.se}`);
    }
  }
  assert.ok(n > 200 && nmf > 100, `${n} ${nmf}`);
});

test('nmi: default path end-to-end equals the R network fit (common and DL random effects; netmeta on a subset)', () => {
  for (const c of FX.independent) for (const model of ['fe', 're']) {
    const studies = c.studies.map(s => ({ study: s.study, t1: s.t1, t2: s.t2, X: s.x.map(v => [v]), TE: s.TE, se: s.se }));
    const f = NMI.fit(studies, [c.x_target], { ref: c.nma.trts[0], model, cov: 'independent', points: 'subgroups' });
    assert.ok(f.ok, `${c.id}: ${f.error}`);
    checkNma(f, c.nma, 'nmaB', 1e-6, c.id);
  }
});

test('nmi: largest differences (printed for the record)', () => {
  console.log('nmi max differences vs R:', JSON.stringify(stats));
});
