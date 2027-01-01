import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import L from '../../shared/location-scale.js';
import { simulatedCases } from './location-scale-simulated.mjs';
import { loadApp } from './review-p08/harness.mjs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const ref = JSON.parse(read('../../validation/location-scale-lrt/reference.json'));
// What the single-start engine gave for the 120 seeded cases before the multi-start search.
const singleStart = new Map(JSON.parse(read('./location-scale-single-start.json')).fits.map(f => [f.id, f]));
const exact = JSON.parse(read('../validate/location-scale-exact.json'));
const D = c => c.x.map(x => [1, x]);
const fit = c => L.fit(c.y, c.v, D(c), D(c));
const close = (a, b, tol = 1e-9) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} vs ${b}`);
// Draft's two simulated exceptions, independently rechecked by location-scale-check.R.
const higher = { 'simulated 24': 0.486905817795262, 'simulated 30': 0.550095333437029 };

test('49 repository cases: LRT agrees with R, using the improved maxima in the two draft exceptions', () => {
  assert.equal(ref.cases.length, 49);
  for (const c of ref.cases) {
    const f = fit(c), t = L.scaleTest(c.y, c.v, D(c), D(c), f);
    assert.equal(t.df, 1);
    if (Object.hasOwn(higher, c.id)) {
      close(f.logLik, higher[c.id]);
      assert.ok(f.logLik > c.ll1 + 0.04);
      // The stored null fit is metafor's numerical stopping point, as in the existing LRT test.
      assert.ok(Math.abs(t.LRT - 2 * (higher[c.id] - c.ll0)) < 1e-5, c.id);
    } else assert.ok(Math.abs(t.LRT - c.LRT) < 1e-5, c.id);
    close(L.logLikAt(c.y, c.v, D(c), D(c), f.alpha), f.logLik);
  }
});

for (const c of exact.cases) test(`${c.id}: retains existing exact R coefficients and covariance`, () => {
  const f = fit(c), e = c.exact;
  for (const j of [0, 1]) {
    assert.ok(Math.abs(f.alpha[j] - e.alpha[j]) / e.alphaSE[j] <= 1e-9);
    close(f.alphaSE[j], e.alphaSE[j]);
    close(f.beta[j], e.beta[j]);
  }
  close(f.alphaVcov[0][1], e.alphaVcov01);
  close(f.logLik, e.logLik, 1e-12);
});

test('120 seeded synthetic cases: never loses the original start and reports its own likelihood', () => {
  let escapedBoundary = 0;
  for (const c of simulatedCases()) {
    const f = fit(c), old = singleStart.get(c.id);
    assert.ok(f.logLik >= old.logLik - 1e-7, c.id);
    close(L.logLikAt(c.y, c.v, D(c), D(c), f.alpha), f.logLik);
    if (old.maxTau2 < 1e-20 && f.logLik > old.logLik + 0.01) escapedBoundary++;
  }
  assert.ok(escapedBoundary >= 8, `only ${escapedBoundary} boundary escapes`);
});

test('escaping the boundary survives a year-like moderator and changed outcome units', () => {
  const c = simulatedCases(1)[0], f = fit(c), shifted = { ...c, x: c.x.map(x => 2000 + 10 * x) };
  const g = fit(shifted), scaled = fit({ ...c, y: c.y.map(y => y * 10), v: c.v.map(v => v * 100) });
  close(g.logLik, f.logLik);
  close(L.logLikAt(c.y, c.v, D(shifted), D(shifted), g.alpha), f.logLik);
  close(scaled.logLik, f.logLik - c.y.length * Math.log(10));
  close(L.scaleTest(c.y, c.v, D(c), D(c), f).LRT, L.scaleTest(c.y, c.v, D(shifted), D(shifted), g).LRT);
});

test('near-identical boundary seeds do not crowd out a shallow positive-tau2 maximum', () => {
  const c = simulatedCases(77)[76], f = fit(c);
  // Independent R check: the original three best-scoring seeds ended at -2.788803286433606.
  close(f.logLik, -2.788785010199562, 1e-9);
  assert.ok(Math.max(...f.tau2) > 1e-4);
});

test('intercept-only and no-intercept models keep the log-likelihoods of the single-start engine', () => {
  const c = exact.cases[1];
  const before = [-11.317007077834496, -11.222977152858984, -9.768951605214436];
  for (const [i, Z] of [c.x.map(() => [1]), c.x.map(x => [x]), c.x.map(x => [x <= 0 ? 1 : 0, x > 0 ? 1 : 0])].entries()) {
    const f = L.fit(c.y, c.v, D(c), Z);
    close(f.logLik, before[i]);
    close(L.logLikAt(c.y, c.v, D(c), Z, f.alpha), f.logLik);
  }
  const f = fit(c);
  assert.equal(L.scaleTest(c.y, c.v, D(c), D(c), { ...f, logLik: f.logLik - 5 }).LRT, null);
});

test('page loads the shared engine and renders the improved fit and likelihood-ratio statistic', () => {
  const html = read('../index.html');
  assert.match(html, /src="\.\.\/shared\/location-scale\.js"/);
  const c = ref.cases.find(c => c.id === 'simulated 24');
  // Match the page's SE input round trip, which can change unidentified boundary alpha.
  const f = fit({ ...c, v: c.v.map(v => Math.sqrt(v) ** 2) });
  const app = loadApp();
  app.window.AlmLocationScale = L;
  app.elements.set('f-scale', { checked: true });
  app.renderRows(c.y.map((y, i) => ({ label: `S${i + 1}`, est: y, se: Math.sqrt(c.v[i]), x: c.x[i] })));
  const table = app.elements.get('stats-wrap').innerHTML;
  assert.ok(table.includes(`χ²(1) = ${(2 * (higher[c.id] - c.ll0)).toFixed(2)}`));
  assert.ok(table.includes(f.beta[0].toFixed(3)));
  assert.ok(table.includes(f.alpha[0].toFixed(3)));
  assert.ok(table.includes(Math.max(...f.tau2).toFixed(4)));
});

test('label keeps experimental status, qualifies historic counts, and avoids unsupported archive claims', () => {
  const label = read('../index.html').match(/Location-scale model:[\s\S]*?<\/span>/)[0];
  assert.match(label, /Experimental/);
  assert.match(label, /previous optimiser/);
  assert.match(label, /multiple starting points/);
  assert.match(label, /very negative scale intercept alone does not establish a flat likelihood/);
  assert.doesNotMatch(label, /1,731|1,502|higher in 140|lower in none|gradient there is zero/);
});

test('a very negative scale intercept alone does not imply a flat likelihood', () => {
  const c = { ...exact.cases[1], x: exact.cases[1].x.map(x => x + 1000) }, f = fit(c);
  assert.ok(f.alpha[0] < -40 && Math.max(...f.tau2) > 0.1);
  assert.ok(f.logLik - L.logLikAt(c.y, c.v, D(c), D(c), [f.alpha[0], 1.1 * f.alpha[1]]) > 5);
});
