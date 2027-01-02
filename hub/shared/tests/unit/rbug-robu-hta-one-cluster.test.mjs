// HTA Mathur-VanderWeele engine (shared/pubbias-sensitivity.js), robust model: inputs that cannot
// support cluster-robust inference. Neighbours of robumeta 2.1 register rows 19, 20 and 43.
// With every effect in ONE cluster and user weights, robumeta 2.1's robu(small = TRUE) returns a
// standard error of 9.5e-17, df 1, p = 0 and a zero-width interval, with no warning (dat.bcg, selection
// ratio 4: b = -0.409989; run 24 Dec 2026, robumeta 2.1 from CRAN source). The engine reproduced that
// (SE 2.1e-16, p 3.3e-16). robu() also accepted negative weights (row 19) and counted clusters whose
// weights are all zero in N for the large-sample df (row 20). The page's own controls pass no clusters
// and build positive weights, so these are reachable through the engine's options only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const P = require(path.resolve(here, '../../../../shared/pubbias-sensitivity.js'));
const s = JSON.parse(fs.readFileSync(path.join(here, 'hta-mathur-vanderweele-r.json'), 'utf8')).sets[0];
const base = { yi: s.yi, vi: s.vi, modelType: 'robust', selectionRatio: 4, tau2Naive: s.tau2 };

test('robust model with all effects in one cluster is refused, not reported with a standard error of zero', () => {
  for (const small of [true, false]) {
    assert.throws(() => P.meta({ ...base, small, cluster: s.yi.map(() => 'A') }), (e) => /at least 2 clusters/i.test(e.userMessage || e.message), `small ${small}`);
    assert.throws(() => P.svalue({ ...base, small, cluster: s.yi.map(() => 'A'), q: 0 }), (e) => /at least 2 clusters/i.test(e.userMessage || e.message));
  }
});

test('two clusters still fit and equal robumeta 2.1 (SE 0.0231636, df 1.00076)', () => {
  const r = P.meta({ ...base, small: true, cluster: s.yi.map((_, i) => i % 2) }).stats;
  assert.ok(Math.abs(r.estimate - -0.409989) < 5e-7);
  assert.ok(Math.abs(r.se - 0.0231636) < 5e-8, `se ${r.se}`);
  assert.ok(Math.abs(r.df - 1.00076) < 5e-6, `df ${r.df}`);
});

test('the fixed-effects model ignores clusters and is unaffected', () => {
  const r = P.meta({ ...base, modelType: 'fixed', cluster: s.yi.map(() => 'A') });
  assert.ok(r.stats.se > 0.01);
});

test('robu(): negative, zero-sum or non-finite weights are refused; zero-weight clusters do not count', () => {
  const id = s.yi.map((_, i) => i), w = s.vi.map(v => 1 / v);
  assert.throws(() => P.robu(s.yi, s.vi, id, w.map((x, i) => (i < 3 ? -x : x)), true), /weight/i);
  assert.throws(() => P.robu(s.yi, s.vi, id, w.map((x, i) => (i === 0 ? NaN : x)), true), /weight/i);
  assert.throws(() => P.robu(s.yi, s.vi, id, w.map(() => 0), true), /weight/i);
  // four studies with weight 0: the large-sample df is (clusters with weight) - 1 = 8, not 12
  const z = P.robu(s.yi, s.vi, id, w.map((x, i) => (i < 4 ? 0 : x)), false);
  const kept = P.robu(s.yi.slice(4), s.vi.slice(4), id.slice(4), w.slice(4), false);
  assert.equal(z.df, 8);
  assert.ok(Math.abs(z.se - kept.se) < 1e-12 && Math.abs(z.estimate - kept.estimate) < 1e-12, `se ${z.se} vs ${kept.se}`);
});
