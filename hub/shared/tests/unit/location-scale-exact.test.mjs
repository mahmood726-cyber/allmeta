// shared/location-scale.js against the exact ML solution of the location-scale model.
// Reference: meta-regression/validate/location-scale-exact.R -> location-scale-exact.json.
// The R script fits metafor::rma(mods = ~x, scale = ~x, link = "log", method = "ML") and
// then takes Newton steps on the symbolic (stats::deriv3) derivatives of the full
// log-likelihood: `exact` is the true optimum and the exact scale covariance, `metafor`
// is what rma reports (BFGS optimum, numDeriv Hessian).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const ctx = vm.createContext({});
vm.runInContext(read('shared/location-scale.js'), ctx, { filename: 'shared/location-scale.js' });
const ref = JSON.parse(read('meta-regression/validate/location-scale-exact.json'));
const fit = c => JSON.parse(JSON.stringify(ctx.AlmLocationScale.fit(c.y, c.v, c.x.map(x => [1, x]), c.x.map(x => [1, x]))));
const rel = (a, r) => Math.abs(a - r) / Math.max(1, Math.abs(r));
const worst = (a, r) => Math.max(...a.map((v, i) => rel(v, r[i])));

test('reference covers the three P08 inputs and six metadat datasets', () => {
  assert.equal(ref.cases.length, 9);
  const input = JSON.parse(read('hub/shared/tests/r/p08-meta-regression-input.json'));
  for (const c of input.ls) {
    const r = ref.cases.find(x => x.id === c.id);
    assert.deepEqual(r.y, c.yi); assert.deepEqual(r.x, c.x);
    assert.ok(worst(r.v, c.vi ?? c.se.map(s => s * s)) < 1e-14);
  }
});

test('the R reference itself is at the optimum: exact gradient below 1e-11', () => {
  for (const c of ref.cases) assert.ok(Math.max(...c.exact.gradient.map(Math.abs)) < 1e-11, c.id);
});

for (const c of ref.cases) test(`${c.id}: page equals the exact ML solution (alpha, SE, covariance, beta, logLik)`, () => {
  const a = fit(c), e = c.exact;
  // Coefficients are compared in units of their standard error (the likelihood is nearly
  // flat in alpha for dat.bcg, SE 3 to 7), SEs and logLik relatively.
  for (const j of [0, 1]) assert.ok(Math.abs(a.alpha[j] - e.alpha[j]) / e.alphaSE[j] <= 1e-9, `alpha[${j}] ${a.alpha[j]} vs exact ${e.alpha[j]}`);
  assert.ok(worst(a.alphaSE, e.alphaSE) <= 1e-9, `alphaSE ${a.alphaSE} vs exact ${e.alphaSE}`);
  assert.ok(rel(a.alphaVcov[0][1], e.alphaVcov01) <= 1e-9, `alphaVcov[0][1] ${a.alphaVcov[0][1]} vs ${e.alphaVcov01}`);
  assert.ok(worst(a.beta, e.beta) <= 1e-9, `beta ${a.beta} vs exact ${e.beta}`);
  assert.ok(rel(a.logLik, e.logLik) <= 1e-12, `logLik ${a.logLik} vs ${e.logLik}`);
});

test('page is never further from the exact solution than metafor, and matches metafor to 1e-3', () => {
  const rows = [];
  for (const c of ref.cases) {
    const a = fit(c), e = c.exact, m = c.metafor;
    const dPage = Math.max(worst(a.alpha, e.alpha), worst(a.alphaSE, e.alphaSE));
    const dR = Math.max(worst(m.alpha, e.alpha), worst(m.alphaSE, e.alphaSE));
    rows.push(`${c.id}: page ${dPage.toExponential(1)}, metafor ${dR.toExponential(1)}`);
    assert.ok(dPage <= dR, `${c.id}: page ${dPage} vs metafor ${dR}`);
    assert.ok(a.logLik >= m.logLik - 1e-12, c.id);
    // metafor's own numbers (BFGS optimum, numerical Hessian) stay within 1e-3 of the page
    assert.ok(Math.max(worst(a.alpha, m.alpha), worst(a.alphaSE, m.alphaSE), worst(a.betaSE, m.betaSE)) <= 1e-3, c.id);
  }
  console.log('max relative distance from the exact alpha/SE -- ' + rows.join('; '));
});
