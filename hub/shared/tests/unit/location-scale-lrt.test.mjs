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
  for (const c of ref.cases) {
    const t = L.scaleTest(c.y, c.v, D(c), D(c)); assert.equal(t.df, 1);
    if (METAFOR_SHORT[c.id]) continue;
    assert.ok(Math.abs(t.LRT - c.LRT) < 1e-5, `${c.id}: ${t.LRT} vs ${c.LRT}`);
  }
});
// Two simulated sets where metafor's BFGS fit of the full model stops below the maximum the page finds (the page
// has a higher log-likelihood, and an independent R evaluation of the likelihood at the page's alpha agrees:
// R log-likelihood 0.486905817795262 and 0.550095333437029, metafor 0.28331 and 0.50713). The statistic is then the
// likelihood-ratio statistic of the actual maxima, not of metafor's stopping point.
const METAFOR_SHORT = { 'simulated 24': 0.486905817795262, 'simulated 30': 0.550095333437029 };
test('where metafor stops short the page log-likelihood is higher and equals the independent R likelihood', () => {
  for (const [id, rll] of Object.entries(METAFOR_SHORT)) {
    const c = ref.cases.find(x => x.id === id), f = L.fit(c.y, c.v, D(c), D(c));
    assert.ok(f.logLik > c.ll1 + 0.04, `${id}: page ${f.logLik} vs metafor ${c.ll1}`);
    assert.ok(Math.abs(f.logLik - rll) < 1e-9);
    assert.ok(Math.abs(L.logLikAt(c.y, c.v, D(c), D(c), f.alpha) - rll) < 1e-9);
  }
});
test('units of the moderator and of the effect do not change the statistic', () => {
  const c = ref.cases[1], a = L.scaleTest(c.y, c.v, D(c), D(c)).LRT, X = c.x.map(x => [1, 50 + 10 * x]);
  assert.ok(Math.abs(L.scaleTest(c.y, c.v, X, X).LRT - a) < 1e-7);
  assert.ok(Math.abs(L.scaleTest(c.y.map(y => 10 * y), c.v.map(v => 100 * v), D(c), D(c)).LRT - a) < 1e-7);
});
test('a larger model that fitted worse gives no statistic instead of zero', () => {
  const c = ref.cases[1], f = L.fit(c.y, c.v, D(c), D(c)); assert.equal(L.scaleTest(c.y, c.v, D(c), D(c), { ...f, logLik: f.logLik - 5 }).LRT, null);
});
