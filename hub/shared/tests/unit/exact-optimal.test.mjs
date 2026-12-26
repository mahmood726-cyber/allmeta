// Optimal conditional interval for a common ratio (shared/exact-optimal.js) against R; values in exact-rare-events/validate/optimal-reference.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../../../../shared/exact-optimal.js'), { rScript } = require('../../../../exact-rare-events/optimal-panel.js');
const REF = require('../../../../exact-rare-events/validate/optimal-reference.json').sets;
const rows = d => d.x.map((x, i) => ({ x, n: d.n[i], y: d.y[i], m: d.m[i] }));
const close = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: ${a} vs ${b}`);

test('median, mid-p interval and strict interval equal the separate R computation', () => {
  for (const [name, d] of Object.entries(REF)) for (const measure of ['OR', 'RR']) {
    const f = E.fit(rows(d), { measure });
    [f.median, ...f.ci, ...f.strict.ci].forEach((v, i) => close(Math.exp(v), d[measure][i], 1e-5, `${name} ${measure} ${i}`));
  }
});
test('the strict odds-ratio interval is R mantelhaen.test(exact = TRUE), and the mid-p interval lies inside it', () => {
  for (const [name, d] of Object.entries(REF)) if (d.mantelhaen) {
    const f = E.fit(rows(d));
    f.strict.ci.forEach((v, i) => close(Math.exp(v), d.mantelhaen[i], 2e-4, `${name} ${i}`));
    assert.ok(f.strict.ci[0] <= f.ci[0] && f.ci[1] < f.strict.ci[1]);
  }
});
test('the paper\'s printed interval 1.01 to 3.01 is met with the metadat arm sizes, not those of its Table 1', () => {
  const d = REF.hine1989, r = E.fit(rows(d), { measure: 'RR' }), t = E.fit(rows({ ...d, n: d.m, m: d.n }), { measure: 'RR' });
  close(Math.exp(r.ci[1]), 3.01, 0.002, 'upper'); close(Math.exp(r.ci[0]), 1.01, 0.012, 'lower (the paper simulates)');
  assert.ok(Math.exp(t.ci[1]) > 3.1);
});
test('equal arms: the rate ratio reduces to one binomial, C(theta) = 1/2 at the symmetric point', () => {
  const s = [{ x: 3, n: 80, y: 3, m: 80 }, { x: 5, n: 90, y: 5, m: 90 }];
  close(E.cdf(s, 0, 'RR'), 0.5, 1e-12, 'C(0)'); close(E.fit(s, { measure: 'RR' }).median, 0, 1e-9, 'median');
});
test('p-value and interval agree about a ratio of 1; studies without events change nothing', () => {
  for (const d of Object.values(REF)) {
    const f = E.fit(rows(d)), g = E.fit([...rows(d), { x: 0, n: 500, y: 0, m: 20 }]);
    assert.equal(f.p < 0.05, f.ci[0] > 0 || f.ci[1] < 0);
    assert.deepEqual(g.ci, f.ci); assert.equal(g.dropped, f.dropped + 1);
  }
});
test('large counts far from ratio 1 do not underflow', () => {
  const f = E.fit([{ x: 1500, n: 2000, y: 100, m: 2000 }, { x: 900, n: 1200, y: 60, m: 1200 }]);
  assert.ok(f.ci[0] < f.mle && f.mle < f.ci[1] && f.ci[1] - f.ci[0] < 0.5); assert.ok(f.p < 1e-300);
  close(f.mle, 4.041190238, 1e-8, 'conditional estimate, R uniroot (mantelhaen.test itself stops with an error on these data)');
});
test('bad input is refused', () => {
  const a = { x: 1, n: 10, y: 2, m: 10 };
  for (const b of [{ x: 11 }, { x: -1 }, { x: 1.5 }, { n: 0 }, { x: NaN }]) assert.throws(() => E.fit([{ ...a, ...b }]), /whole numbers/);
  assert.throws(() => E.fit([{ ...a, x: 0, y: 0 }]), /no study has/); assert.throws(() => E.fit([]), /at least 1 study/);
  assert.throws(() => E.fit([a], { level: 95 }), /level/); assert.throws(() => E.fit([a], { measure: 'RD' }), /OR or RR/);
});
test('the R script holds the data, the level and finite or Inf limits only', () => {
  const s = rScript(rows(REF.onearm), E.fit(rows(REF.onearm), { level: 0.9 }));
  assert.match(s, /x <- c\(0, 0, 0\)/); assert.match(s, /level <- 0\.9;/); assert.match(s, /-Inf/); assert.doesNotMatch(s, /undefined|NaN|Infinity/);
});
