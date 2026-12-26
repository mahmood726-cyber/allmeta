// nmi (shared/nmi.js) against the AUTHORS' OWN code on the AUTHORS' OWN example data (Harari et al. 2023: Example_AgD_NMI.csv +
// Example_IPD.csv with two effect modifiers, the 3D files with three; 6 aggregate studies and 1 IPD study each).
// Fixture: nmi-authors-example-r-validation.json, written by nmi-authors-example-r-validation.R, which runs the authors'
// NMI_Functions.R unchanged at the target their script uses and at 5-6 more targets (one outside the range of the data).
// The synthetic corpus in nmi-r-validation.test.mjs uses the same reference code on seeded data; this one uses the data
// the authors published with it. The authors' network step is a BUGS model, so the page's NMA step is compared with
// netmeta / weighted least squares on the reference's interpolated contrasts, as there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const NMI = require('../../../../shared/nmi.js');
const FX = JSON.parse(readFileSync(new URL('./nmi-authors-example-r-validation.json', import.meta.url), 'utf8'));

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


test('nmi authors\' example: fixture present, 13 targets from two examples', () => {
  assert.match(FX.R, /^R version 4\./);
  assert.equal(FX.cases.length, 13);
  assert.ok(FX.cases.some(c => c.p === 3) && FX.cases.some(c => c.x_target.some(v => v > 1)), 'three modifiers and an extrapolation target');
});

test('nmi: BLUP design equals the authors\' BLUP_impute (aggregate studies)', () => {
  let n = 0;
  for (const c of FX.cases) for (const s of c.studies) {
    if (s.ipd) continue;
    const X = NMI.blupDesign(s.X[0], s.n, c.rho);
    assert.equal(X.length, s.X.length);
    X.forEach((row, i) => row.forEach((v, j) => {
      const d = Math.abs(v - s.X[i][j]); bump('blup', d); n++;
      assert.ok(d < 1e-12, `${c.id} study ${s.study} X[${i}][${j}] ${v} vs ${s.X[i][j]}`);
    }));
  }
  assert.ok(n > 100, String(n));
});

test('nmi: min-norm interpolation equals the authors\' NMI_interpolation (TE* and SE*)', () => {
  let n = 0, shifted = 0;
  for (const c of FX.cases) for (const s of c.studies) {
    const r = NMI.interpolateStudy({ X: s.X, TE: s.TE, se: s.se }, c.x_target, { cov: 'minnorm' });
    assert.ok(!r.error, `${c.id} study ${s.study}: ${r.error}`);
    if (s.lambda_min <= 0) shifted++;
    const sc = Math.max(...s.TE.map(Math.abs));
    const d1 = rel(r.TE, s.TE_star, sc), d2 = rel(r.se, s.se_star);
    bump('teA', d1); bump('seA', d2); n++;
    assert.ok(d1 < 1e-9, `${c.id} study ${s.study} TE* ${r.TE} vs ${s.TE_star}`);
    assert.ok(d2 < 1e-6, `${c.id} study ${s.study} SE* ${r.se} vs ${s.se_star} (lambda_min ${s.lambda_min})`);
  }
  assert.ok(n >= 40, String(n));
  console.log('studies where the reference shifted its eigenvalues:', shifted);
});

test('nmi: end-to-end fit (min-norm) equals the R network fit of the reference\'s interpolated contrasts', () => {
  for (const c of FX.cases) for (const model of ['fe', 're']) {
    const studies = c.studies.map(s => ({ study: 's' + s.study, t1: s.t1, t2: s.t2, X: s.X, TE: s.TE, se: s.se }));
    const f = NMI.fit(studies, c.x_target, { ref: c.nma.trts[0], model, cov: 'minnorm' });
    assert.ok(f.ok, `${c.id}: ${f.error}`);
    checkNma(f, c.nma, 'nmaA', 1e-6, c.id);
  }
});


test('nmi authors\' example: largest differences (printed for the record)', () => {
  console.log('nmi authors example max differences vs R:', JSON.stringify(stats));
});
