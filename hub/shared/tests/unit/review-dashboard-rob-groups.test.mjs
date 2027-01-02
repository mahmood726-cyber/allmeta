// The dashboard's test for differences between risk-of-bias groups, against metafor.
// R: each group fitted with rma(y, v, method = m), then rma(estimates, sei = their standard errors, method = "FE")$QE and $QEp
// (metafor 4.8-0, control = list(threshold = 1e-12, tol = 1e-12, maxiter = 10000)).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const D = createRequire(import.meta.url)('../../../../shared/review-dashboard-core.js');
const y = [.3, .1, -.2, .5, .9, .4, .75, -.1, .2], v = [.02, .03, .05, .03, .04, .02, .06, .03, .05];
const rob = ['low', 'low', 'low', 'some', 'some', 'high', 'high', 'high', 'high'];
const studies = y.map((yi, i) => ({ label: 'S' + i, yi, vi: v[i], rob: rob[i] }));
const R = { REML: [5.740471774412, 0.056685553606], DL: [5.729580008660, 0.056995098599], PM: [5.687810201627, 0.058197952760], FE: [10.786022572111, 0.004548256592] };
for (const [method, [Q, p]] of Object.entries(R)) for (const knha of [false, true]) {
  test(`risk-of-bias groups, ${method}${knha ? ', Hartung-Knapp intervals' : ''}: Q and p equal metafor`, () => {
    const r = D.runAnalysis('robgroups', studies, { method, knha, exclude: [] });
    assert.ok(Math.abs(r.extra.Q - Q) < 1e-6, `Q ${r.extra.Q} against ${Q}`); assert.ok(Math.abs(r.extra.p - p) < 1e-6, `p ${r.extra.p} against ${p}`);
    assert.equal(r.extra.df, 2); assert.equal(r.rows.length, 3);
  });
}
test('two identical studies in a group give a number, not NaN', () => {
  const s = [[.3, .02, 'low'], [.3, .03, 'low'], [.2, .04, 'high'], [.5, .03, 'high']].map((x, i) => ({ label: 'S' + i, yi: x[0], vi: x[1], rob: x[2] }));
  const r = D.runAnalysis('robgroups', s, { method: 'REML', knha: true, exclude: [] });
  assert.ok(Number.isFinite(r.extra.Q)); assert.doesNotMatch(r.text, /NaN/);
});
