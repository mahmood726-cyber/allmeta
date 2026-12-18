// surrogate-validation: van Houwelingen bivariate random-effects model (shared/surrogate-bivariate.js).
// Reference: surrogate-validation/validate/bivariate-exact.R (.json): an optimum found in R from the exact
// matrix-form gradient (gradient ~1e-13), mvmeta's own answer, and profile-likelihood intervals by uniroot.
// Before this file the page stated "does not fit the Daniels-Hughes or van Houwelingen models" and had no engine.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const ctx = { console }; ctx.globalThis = ctx; ctx.window = ctx; vm.createContext(ctx);
for (const f of ['shared/surrogate-v1.js', 'shared/surrogate-bivariate.js', 'surrogate-validation/view.js']) vm.runInContext(read(f), ctx);
const B = ctx.AlmSurrogateBivariate;
const REF = JSON.parse(read('surrogate-validation/validate/bivariate-exact.json'));
const pairsOf = (c) => c.s.map((s, i) => ({ label: 't' + i, s, f: c.f[i], seS: c.seS[i], seF: c.seF[i], rho: c.rw[i] }));
const scaleOf = (c) => {
  const v = (a) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1); };
  return [v(c.s) + c.seS.reduce((x, y) => x + y * y, 0) / c.s.length, v(c.f) + c.seF.reduce((x, y) => x + y * y, 0) / c.f.length];
};
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: page ${a}, R ${b}, diff ${Math.abs(a - b)}`);

assert.equal(REF.cases.length, 9);

for (const c of REF.cases) for (const method of ['reml', 'ml']) {
  test(`bivariate ${method.toUpperCase()} vs exact R optimum: ${c.id}`, () => {
    const R = c[method], X = R.exact, r = B.fit({ pairs: pairsOf(c), method });
    assert.equal(r.ok, true);
    const [vs, vf] = scaleOf(c), T = 1e-10;
    near(r.mu.s, X.mu[0], T * Math.sqrt(vs), 'mean surrogate effect');
    near(r.mu.f, X.mu[1], T * Math.sqrt(vf), 'mean final effect');
    near(r.mu.seS, X.se[0], T * Math.sqrt(vs), 'SE of mean surrogate effect');
    near(r.mu.seF, X.se[1], T * Math.sqrt(vf), 'SE of mean final effect');
    near(r.mu.cov, X.covMu, T * Math.sqrt(vs * vf), 'covariance of the means');
    near(r.psi.ss, X.psi[0], T * vs, 'between-trial variance, surrogate');
    near(r.psi.ff, X.psi[1], T * vf, 'between-trial variance, final');
    near(r.psi.sf, X.psi[2], T * Math.sqrt(vs * vf), 'between-trial covariance');
    near(r.logLik, X.logLik, 1e-10 * Math.max(1, Math.abs(X.logLik)), 'log likelihood');
    if (X.rho == null) {
      assert.equal(r.rho, null); assert.equal(r.r2, null); assert.equal(r.ci, null);
      assert.match(r.boundary, /estimated at 0/);
    } else {
      near(r.rho, X.rho, 1e-9, 'between-trial correlation');
      near(r.r2, X.rho * X.rho, 2e-9, 'R squared');
      near(r.ci.rho[0], R.ci_rho[0], 1e-8, 'profile interval, lower');
      near(r.ci.rho[1], R.ci_rho[1], 1e-8, 'profile interval, upper');
      if (Math.abs(X.rho) === 1) { assert.equal(Math.abs(r.rho), 1); assert.match(r.boundary, /edge of its range/); }
      else assert.equal(r.boundary, null);
      assert.ok(r.ci.rho[0] <= r.rho && r.rho <= r.ci.rho[1]);
      assert.ok(r.ci.r2[0] <= r.r2 + 1e-12 && r.r2 <= r.ci.r2[1] + 1e-12);
    }
  });
}

test('bivariate: the page is at least as near the optimum as mvmeta, and mvmeta agrees to its optimiser precision', () => {
  let worstMv = 0;
  for (const c of REF.cases) for (const method of ['reml', 'ml']) {
    const mv = c[method].mvmeta; if (!mv) continue;
    const r = B.fit({ pairs: pairsOf(c), method, ci: false }), [vs, vf] = scaleOf(c);
    assert.ok(r.logLik >= mv.logLik - 1e-9, `${c.id} ${method}: page logLik ${r.logLik} below mvmeta ${mv.logLik}`);
    near(r.psi.ss, mv.psi[0], 1e-3 * vs, `${c.id} ${method} psi_ss vs mvmeta`);
    near(r.psi.ff, mv.psi[1], 1e-3 * vf, `${c.id} ${method} psi_ff vs mvmeta`);
    near(r.mu.s, mv.mu[0], 1e-3 * Math.sqrt(vs), `${c.id} ${method} mu_s vs mvmeta`);
    near(r.mu.f, mv.mu[1], 1e-3 * Math.sqrt(vf), `${c.id} ${method} mu_f vs mvmeta`);
    worstMv = Math.max(worstMv, mv.logLik - c[method].exact.logLik);
  }
  assert.ok(worstMv <= 1e-9, 'mvmeta never beats the exact optimum');
});

test('bivariate: the answer does not depend on units, trial order or the sign of the surrogate', () => {
  const c = REF.cases.find((x) => /hyp/.test(x.id)), p = pairsOf(c), a = B.fit({ pairs: p });
  const scaled = B.fit({ pairs: p.map((q) => ({ ...q, s: q.s * 1000, seS: q.seS * 1000, f: q.f / 500, seF: q.seF / 500 })) });
  near(scaled.rho, a.rho, 1e-10, 'rho after rescaling'); near(scaled.ci.rho[0], a.ci.rho[0], 1e-8, 'interval after rescaling');
  near(scaled.slope, a.slope / 500 / 1000, 1e-12 * Math.abs(a.slope), 'slope after rescaling');
  const rev = B.fit({ pairs: p.slice().reverse() }); near(rev.rho, a.rho, 1e-11, 'rho after reordering');
  const flip = B.fit({ pairs: p.map((q) => ({ ...q, s: -q.s, rho: -q.rho })) });
  near(flip.rho, -a.rho, 1e-11, 'rho after sign flip'); near(flip.ci.rho[0], -a.ci.rho[1], 1e-8, 'interval after sign flip');
  near(flip.r2, a.r2, 1e-11, 'R squared after sign flip');
});

test('bivariate: refuses bad input by name instead of fitting', () => {
  const ok = pairsOf(REF.cases[0]);
  assert.match(B.fit({ pairs: ok.slice(0, 2) }).error, /at least 3 trials/);
  assert.match(B.fit({ pairs: ok.map((q, i) => (i ? q : { ...q, seS: 0 })) }).error, /standard errors must be above 0/);
  assert.match(B.fit({ pairs: ok.map((q, i) => (i ? q : { ...q, rho: 1 })) }).error, /strictly between -1 and 1/);
  assert.match(B.fit({ pairs: ok.map((q, i) => (i ? q : { ...q, f: NaN })) }).error, /finite number/);
  assert.match(B.fit({ pairs: ok, method: 'dl' }).error, /reml/);
});

// ---- page wiring (same mock document as surrogate-validation/tests/page-contract.test.cjs) ----
function page() {
  const nodes = {};
  const node = (id) => (nodes[id] ||= { value: '', innerHTML: '', textContent: '', hidden: false, handlers: {}, addEventListener(e, fn) { this.handlers[e] = fn; } });
  const c = { document: { getElementById: node }, AlmSurrogate: ctx.AlmSurrogate, AlmSurrogateBivariate: B, AlmSurrogateView: ctx.AlmSurrogateView };
  c.window = c; vm.createContext(c);
  for (const m of read('surrogate-validation/index.html').matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(m[1], c);
  return { c, node };
}

test('page: 4-column format is unchanged (5-field rows still refused, no bivariate panel or export key)', () => {
  const p = page(); p.node('btn-example').handlers.click();
  assert.equal(p.c.__lastSurrogate.k, 6); assert.equal(p.c.__lastSurrogateBivariate, null);
  assert.equal(p.node('biv-panel').hidden, true); assert.equal(p.node('biv-result').innerHTML, '');
  assert.ok(!/"bivariate"/.test(ctx.AlmSurrogateView.exportJSON(p.c.__lastSurrogatePairs, p.c.__lastSurrogate, p.c.__lastSurrogateBivariate)));
  p.node('f-data').value += '\nTrial X, -3.0, -0.10, 0.10, 99'; p.node('f-data').handlers.input();
  assert.match(p.node('input-issues').textContent, /line 8: 5 fields \(need exactly 4/);
  assert.equal(p.c.__lastSurrogate.k, 6);
});

test('page: 6-column format fits the bivariate model, shows it in its own panel and exports it', () => {
  const p = page(); p.node('btn-example-biv').handlers.click();
  assert.equal(p.node('f-format').value, '6'); assert.equal(p.node('biv-panel').hidden, false);
  const b = p.c.__lastSurrogateBivariate;
  assert.equal(b.reml.k, 10); near(b.reml.r2, 0.8421122659913137, 1e-9, 'example R squared');
  assert.match(p.node('biv-result').innerHTML, /Trial-level R² \(REML\)<\/span><span class="bv"[^>]*>0\.84</);
  assert.match(p.node('biv-result').innerHTML, /0\.03 to 1\.00/);
  // the six cards of the main panel keep their class; bivariate cards use another, so the frozen card contract holds
  assert.equal(Array.from(p.node('result').innerHTML.matchAll(/<span class="v">/g)).length, 6);
  assert.ok(/"bivariate"/.test(ctx.AlmSurrogateView.exportJSON(p.c.__lastSurrogatePairs, p.c.__lastSurrogate, b)));
  // rows are refused by name
  p.node('f-data').value = 'A, -1, -0.1, 0.1, 0.2, 0.3\nB, -2, -0.2, 0.1, 0.2\nC, -3, -0.2, 0.1, 0, 0.3\nD, -4, -0.4, 0.1, 0.2, 1\nE, -5, -0.3, 0.1\nF, -6, -0.5, 0.1, 0.2, 0.3';
  p.node('f-data').handlers.input();
  const t = p.node('input-issues').textContent;
  assert.match(t, /line 3: SE\(surrogate\) not > 0/); assert.match(t, /line 4: within-trial correlation/); assert.match(t, /line 5: 4 fields \(need 5 or 6/);
  assert.equal(p.c.__lastSurrogatePairs.length, 3); assert.equal(p.c.__lastSurrogatePairs[1].rho, 0);
  // too few rows: nothing stale stays
  p.node('f-data').value = 'A, -1, -0.1, 0.1, 0.2'; p.node('f-data').handlers.input();
  assert.equal(p.c.__lastSurrogateBivariate, null); assert.equal(p.node('biv-result').innerHTML, '');
});

test('page: footer says what is and is not fitted', () => {
  const h = read('surrogate-validation/index.html');
  assert.match(h, /van Houwelingen bivariate random-effects model/);
  // The Daniels-Hughes model is fitted since surrogate-daniels-hughes.js (its checks: surrogate-validation-dh-r-validation.test.mjs);
  // the footer must say how, and must no longer say it is not fitted.
  assert.match(h, /fits the Bayesian Daniels-Hughes model/); assert.doesNotMatch(h, /Daniels-Hughes model is not fitted/);
});
