// transported-nma: the page's engine (shared/transported-nma-v1.js: entropy-balancing weights, then a
// Paule-Mandel random-effects network fit with each study's variance divided by n * weight) against a reference
// built from published R packages, not from a re-implementation of the page
// (transported-nma-r-validation.json, built by transported-nma-r-validation.R):
//   weights, ESS       ebal::ebalance (CRAN ebal 0.2-1), target profile as the single treated unit
//   tau2               root of netmeta's Q = df at standard errors sqrt(se^2 + tau2)
//   league, P-scores   netmeta::netmeta(tau.preset) and netrank()
// Cases: the page example, a two-covariate network, Senn 2013 and Linde 2016 two-arm studies (two targets each),
// 40 simulated connected networks with 3-6 treatments and one or two covariates.
// The page's confidence limits use a t quantile on the residual degrees of freedom and netmeta a normal quantile;
// that is the page's stated convention, so estimates and standard errors are compared, not limits.
//   node --test hub/shared/tests/unit/transported-nma-r-validation.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../../..');
const require = createRequire(import.meta.url);
globalThis.window = globalThis;
globalThis.AlmMaCore = require(path.join(root, 'shared/ma-core.js'));
globalThis.AlmMultiplicativeNMA = require(path.join(root, 'shared/multiplicative-nma.js'));
const T = require(path.join(root, 'shared/transported-nma-v1.js'));
// Observed on 46 networks (coverage asserted below): weights 4e-11, ESS 9e-11, tau2 3e-12, estimates 2e-10 of an SE, SEs 7e-11, P-scores 4e-11.
const W_TOL = 1e-9, ESS_TOL = 1e-9, TAU_TOL = 1e-9, EST_TOL = 1e-8, SE_TOL = 1e-9, PS_TOL = 1e-9;
const REF = JSON.parse(fs.readFileSync(path.join(here, 'transported-nma-r-validation.json'), 'utf8'));

// netmeta's treat1 is the page's second treatment of a row: the page reads "A, B, y" as y = B - A.
function run(c) {
  const studies = c.cov.map((r) => ({ cov: Object.fromEntries(c.covnames.map((nm, j) => [nm, r[j]])) }));
  const rows = c.te.map((y, i) => ({ trtA: c.t2[i], trtB: c.t1[i], yi: y, sei: c.se[i], study: i }));
  const target = Object.fromEntries(c.covnames.map((nm, j) => [nm, c.target[j]]));
  return T.run({ studies, rows, treatments: c.treatments, target, higherIsBetter: c.higher });
}
const fits = REF.cases.map((c) => ({ c, r: run(c) }));
const worst = (fn) => { let mx = 0, at = ''; for (const { c, r } of fits) for (const v of fn(c, r)) if (!(v <= mx)) { mx = v; at = c.id; } return { mx, at }; };

test('reference: page example, two real networks, 40 simulated; the page fits every one', () => {
  assert.equal(REF.cases.length, 46);
  assert.match(REF._reference, /netmeta 3\.4-0, ebal 0\.2-1/);
  for (const { c, r } of fits) assert.ok(r.ok, c.id + ': ' + r.error);
  assert.ok(REF.cases.some((c) => c.id.startsWith('Senn2013')) && REF.cases.some((c) => c.id.startsWith('Linde2016')));
});

test('entropy-balancing weights and effective sample size equal ebal::ebalance', () => {
  const w = worst((c, r) => r.transport.weights.map((v, i) => Math.abs(v - c.w[i])));
  const e = worst((c, r) => [Math.abs(r.transport.ess / c.ess - 1)]);
  assert.ok(w.mx <= W_TOL, `weights ${w.mx} at ${w.at}`);
  assert.ok(e.mx <= ESS_TOL, `ESS ${e.mx} at ${e.at}`);
});

for (const which of ['source', 'transported']) {
  test(`${which} network: tau2, every league estimate and SE, and P-scores equal netmeta`, () => {
    let cells = 0;
    const t = worst((c, r) => [Math.abs(r[which].tau2 - c[which].tau2)]);
    const est = worst((c, r) => { const out = [], K = c.treatments.length;
      for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) if (i !== j) { cells++; out.push(Math.abs(r[which].league[i][j].estimate - c[which].te[i][j]) / c[which].se[i][j]); }
      return out; });
    const se = worst((c, r) => { const out = [], K = c.treatments.length;
      for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) if (i !== j) out.push(Math.abs(r[which].league[i][j].se / c[which].se[i][j] - 1));
      return out; });
    const ps = worst((c, r) => c.treatments.map((nm, i) => Math.abs(r[which].pScore[nm] - c[which].pscore[i])));
    assert.equal(cells, 1172); // per fit; 2344 across source and transported fits combined
    assert.ok(t.mx <= TAU_TOL, `tau2 ${t.mx} at ${t.at}`);
    assert.ok(est.mx <= EST_TOL, `estimate (in SE units) ${est.mx} at ${est.at}`);
    assert.ok(se.mx <= SE_TOL, `SE (relative) ${se.mx} at ${se.at}`);
    assert.ok(ps.mx <= PS_TOL, `P-score ${ps.mx} at ${ps.at}`);
  });
}

test('degrees of freedom of the heterogeneity test equal netmeta', () => {
  for (const { c, r } of fits) { assert.equal(r.source.df, c.source.df, c.id); assert.equal(r.transported.df, c.transported.df, c.id); }
});
