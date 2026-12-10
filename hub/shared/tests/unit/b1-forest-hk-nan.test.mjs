// Same defect Codex found on #879 (cumulative): pT2 treated a NaN t statistic like +Inf.
// R 4.5.1 / meta 8.3 (webR), metagen(TE, c(1, 1), method.tau = "REML", method.random.ci = "HK"):
//   TE = c(0, 0):     seTE.random 0, statistic NaN, pval NaN, CI 0 to 0
//   TE = c(0.5, 0.5): seTE.random 0, statistic Inf, pval 0,   CI 0.5 to 0.5
//   adhoc.hakn.ci "se"/"IQWiG6" (both TE): se 0.7071068, p 1 / 0.6081734; "ci": p 1 / 0.4795001.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
globalThis.AlmHetCI = require('../../../../shared/heterogeneity-ci.js');
const P = require('../../../../forest-plot/pooling-options.js');
const st = (y) => y.map((e, i) => ({ est: e, se: 1, v: 1, label: 's' + i }));

test('HK, two identical zero studies: p NaN as in meta', () => {
  const r = P.analyze(st([0, 0]), { method: 'REML', ci: 'HK', pi: 'V' }).random;
  assert.equal(r.se, 0);
  assert.ok(Number.isNaN(r.stat));
  assert.ok(Number.isNaN(r.p), 'p should be NaN, got ' + r.p);
});

test('HK, identical nonzero studies, and ad hoc variants: as in meta', () => {
  const r = P.analyze(st([0.5, 0.5]), { method: 'REML', ci: 'HK', pi: 'V' }).random;
  assert.equal(r.stat, Infinity); assert.equal(r.p, 0);
  const R = { 'HK-se': [1, 0.6081734], 'HK-ci': [1, 0.4795001], 'HK-IQWiG6': [1, 0.6081734] };
  for (const [ci, [p0, p5]] of Object.entries(R)) {
    assert.ok(Math.abs(P.analyze(st([0, 0]), { method: 'REML', ci, pi: 'V' }).random.p - p0) < 1e-6, ci);
    assert.ok(Math.abs(P.analyze(st([0.5, 0.5]), { method: 'REML', ci, pi: 'V' }).random.p - p5) < 1e-6, ci);
  }
});

// Codex #881: the exported metagen() call had meta's default control (ML tau^2 0 where the optimum is 1.6e-5).
// One rule with influence/radial-re.js (#885): threshold/tol 1e-12 * max(1, range(TE)^2, max(seTE^2)),
// maxiter 10000, tau2.max max(1e8, 100 * range^2). The exported script, run verbatim in R 4.5.1 / meta 8.3 (webR),
// fits all 75 cases (REML/ML/PM/EB/SJ x HK on 0,100,200 SE 1; 0,1e5,2e5 SE 1; 3200,4500,4200 SE 450,150,100; 12 corpus
// datasets) and matches the panel's tau^2 and estimate to 3.1e-10 relative.
test('exported R call carries the scaled convergence control', () => {
  const big = [0, 100, 200].map((e, i) => ({ est: e, se: 1, label: 's' + i }));
  assert.match(P.rCode(big, { method: 'ML', ci: 'HK', pi: 'V' }), /control = list\(threshold = 4e-8, tol = 4e-8, maxiter = 10000, tau2\.max = 1e8\)/);
  const unit = [0.1, 0.3, -0.2].map((e, i) => ({ est: e, se: 0.2, label: 's' + i }));
  assert.match(P.rCode(unit, { method: 'REML', ci: 'classic', pi: 'V' }), /control = list\(threshold = 1e-12, tol = 1e-12, maxiter = 10000, tau2\.max = 1e8\)/);
});
