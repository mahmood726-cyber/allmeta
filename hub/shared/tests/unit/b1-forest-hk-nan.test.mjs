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
