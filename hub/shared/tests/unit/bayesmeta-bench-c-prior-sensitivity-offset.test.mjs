// bayesmeta bench, lane C (24 Dec 2026). Fault class of bayesmeta 3.5 findings 3, 5, 6: a summary that is right near
// zero and wrong, with no message, once every estimate is moved far from zero.
// shared/prior-sensitivity.js (the "change the prior" panel of bma-tau-priors) took SD^2 = E[m^2] - E[m]^2 and the
// log-likelihood term q + m^2 P / 2 on raw values. Before the fix, the same five studies moved by 1e6 gave
// SD 0.16011 (half-normal), 0.16238 (half-Cauchy) and 0.14574 (uniform) where the values at 0 are
// 0.16218, 0.16608 and 0.14401. Shifts of 20, 30 and 200 were already exact to 1e-9 (pinned too).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const S = require('../../../../shared/prior-sensitivity.js');

const y = [0.1, 0.35, -0.2, 0.8, 0.4], v = [0.2, 0.15, 0.3, 0.25, 0.1].map((s) => s * s);
const BASE = { halfNormal: [0.3207729889, 0.1621841534, -0.0279415060, 0.638036199], halfCauchy: [0.3215007331, 0.1660814314, -0.0290673649, 0.638850720], uniform: [0.3215581360, 0.1440059894, 0.0125071867, 0.605409406] };

for (const family of Object.keys(BASE)) {
  test(`prior sensitivity, ${family}: mean, SD and 95% limits do not change when every estimate is moved (20 to 1e6)`, () => {
    const b = S.fit(y, v, { family, scale: 0.5 });
    [b.mean, b.sd, b.lo, b.hi].forEach((x, i) => assert.ok(Math.abs(x - BASE[family][i]) < 2e-9, `value at 0, item ${i}: ${x}`));
    for (const sh of [20, 30, 200, 1e4, 1e6, -1e6]) {
      const r = S.fit(y.map((a) => a + sh), v, { family, scale: 0.5 }), tol = Math.max(1e-9, Math.abs(sh) * 1e-14);
      assert.ok(Math.abs(r.sd / b.sd - 1) < tol, `shift ${sh}: SD ${r.sd} against ${b.sd}`);
      assert.ok(Math.abs(r.mean - sh - b.mean) < tol * Math.max(1, Math.abs(sh)), `shift ${sh}: mean`);
      assert.ok(Math.abs(r.lo - sh - b.lo) < 10 * tol * Math.max(1, Math.abs(sh)) && Math.abs(r.hi - sh - b.hi) < 10 * tol * Math.max(1, Math.abs(sh)), `shift ${sh}: limits ${r.lo - sh}, ${r.hi - sh}`);
      assert.ok(Math.abs(r.tauMean / b.tauMean - 1) < tol, `shift ${sh}: tau mean`);
    }
  });
}

test('prior sensitivity with a normal effect prior: moving the estimates and the prior mean together changes nothing', () => {
  const b = S.fit(y, v, { family: 'halfNormal', scale: 0.5, mu: { m0: 0.1, sd: 1 } });
  for (const sh of [200, 1e6]) {
    const r = S.fit(y.map((a) => a + sh), v, { family: 'halfNormal', scale: 0.5, mu: { m0: 0.1 + sh, sd: 1 } }), tol = Math.max(1e-9, sh * 1e-14);
    assert.ok(Math.abs(r.sd / b.sd - 1) < tol, `shift ${sh}: SD ${r.sd} against ${b.sd}`);
    assert.ok(Math.abs(r.mean - sh - b.mean) < tol * sh, `shift ${sh}: mean`);
  }
});
