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
  assert.match(P.rCode(big, { method: 'ML', ci: 'HK', pi: 'V' }), /control = list\(threshold = 4e-8, tol = 4e-8, maxiter = 10000, tau2\.max = 1e8, tau2\.init = [0-9.e+-]+\)/);
  const unit = [0.1, 0.3, -0.2].map((e, i) => ({ est: e, se: 0.2, label: 's' + i }));
  assert.match(P.rCode(unit, { method: 'REML', ci: 'classic', pi: 'V' }), /control = list\(threshold = 1e-12, tol = 1e-12, maxiter = 10000, tau2\.max = 1e8, tau2\.init = [0-9.e+-]+\)/);
});

// Codex #881 re-review: Fisher scoring in the exported call climbs to the mode nearest metafor's start, which can be
// lower than the page's (global, shared ma-core search). The export now passes tau2.init = the page's estimate for
// ML/REML/EB. R 4.5.1 / meta 8.3 (webR), 200 two-mode inputs, ML: without tau2.init R differed from the page on 8, each
// time at a lower log-likelihood (e.g. TE 7.754, -3.886, -3.032, SE 3.306, .042, .136: R 14.7134, logLik -6.2288 vs
// page 0.20929, -6.1237); with it, 0 of 200 differ.
test('exported call starts R at the page\'s tau^2 for ML/REML/EB', () => {
  const st = [[7.754, 3.306], [-3.886, 0.042], [-3.032, 0.136]].map(([est, se], i) => ({ est, se, label: 's' + i }));
  const t2 = P.analyze(st, { method: 'ML', ci: 'classic', pi: 'V' }).het.tau2;
  assert.ok(Math.abs(t2 - 0.20928682601330612) < 1e-8, 'page ML tau2 ' + t2);
  assert.match(P.rCode(st, { method: 'ML', ci: 'classic', pi: 'V' }), new RegExp('tau2\\.init = ' + String(Number(t2.toPrecision(17))).replace('.', '\\.') + '\\)'));
  assert.doesNotMatch(P.rCode(st, { method: 'DL', ci: 'classic', pi: 'V' }), /tau2\.init/);
});
