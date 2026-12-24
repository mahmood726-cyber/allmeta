// shared/location-scale.js scaleTest() against anova() of two metafor ML fits (validation/location-scale-lrt/reference.R).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const L = createRequire(import.meta.url)('../../../../shared/location-scale.js');
const ref = JSON.parse(readFileSync(new URL('../../../../validation/location-scale-lrt/reference.json', import.meta.url), 'utf8'));
const D = c => c.x.map(x => [1, x]);
test('49 data sets: the statistic equals metafor anova() within 1e-5', () => {
  assert.equal(ref.cases.length, 49);
  for (const c of ref.cases) { const t = L.scaleTest(c.y, c.v, D(c), D(c)); assert.equal(t.df, 1); assert.ok(Math.abs(t.LRT - c.LRT) < 1e-5, `${c.id}: ${t.LRT} vs ${c.LRT}`); }
});
test('units of the moderator and of the effect do not change the statistic', () => {
  const c = ref.cases[1], a = L.scaleTest(c.y, c.v, D(c), D(c)).LRT, X = c.x.map(x => [1, 50 + 10 * x]);
  assert.ok(Math.abs(L.scaleTest(c.y, c.v, X, X).LRT - a) < 1e-7);
  assert.ok(Math.abs(L.scaleTest(c.y.map(y => 10 * y), c.v.map(v => 100 * v), D(c), D(c)).LRT - a) < 1e-7);
});
test('a larger model that fitted worse gives no statistic instead of zero', () => {
  const c = ref.cases[1], f = L.fit(c.y, c.v, D(c), D(c)); assert.equal(L.scaleTest(c.y, c.v, D(c), D(c), { ...f, logLik: f.logLik - 5 }).LRT, null);
});
