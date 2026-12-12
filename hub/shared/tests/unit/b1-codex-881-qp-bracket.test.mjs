// Codex #881 (third round): the exported metagen() call capped R's Q-profile search at tau2.max = max(1e8, 100 range^2),
// below the panel's tau^2 upper bound, so R printed ">400000000" where the panel shows 2036506539.
// TE 0, 2000; seTE 100, 100; REML, classic CI, PI "V".
//   two-study closed form: ((2000^2 / qchisq(0.025, 1)) - 100^2 - 100^2) / 2 = 2036506539.4393
//   R 4.6.0, meta 8.5-0: the exported call with tau2.max = 4e8 prints the upper limit as > 4e8; with the
//   exported call of this commit (tau2.max = 2.04e10) m$upper.tau2 = 2036506539.44 (see the PR body).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
globalThis.AlmHetCI = require('../../../../shared/heterogeneity-ci.js');
const P = require('../../../../forest-plot/pooling-options.js');

test('exported tau2.max brackets the panel\'s Q-profile upper bound', () => {
  const st = [{ est: 0, se: 100, label: 'a' }, { est: 2000, se: 100, label: 'b' }];
  for (const method of ['REML', 'DL', 'PM', 'ML']) {
    const r = P.analyze(st, { method, ci: 'classic', pi: 'V' });
    assert.ok(Math.abs(r.het.tau2_hi - 2036506539.4393) < 1e-3 * 2036506539, method + ' panel bound ' + r.het.tau2_hi);
    const m = /tau2\.max = ([0-9.e+-]+)/.exec(P.rCode(st, { method, ci: 'classic', pi: 'V' }));
    assert.ok(m && Number(m[1]) >= 5 * r.het.tau2_hi, method + ' exported tau2.max ' + (m && m[1]));
  }
});
