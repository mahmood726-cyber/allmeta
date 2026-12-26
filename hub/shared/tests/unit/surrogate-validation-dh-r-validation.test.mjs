// surrogate-validation: Daniels-Hughes model (shared/surrogate-daniels-hughes.js) against R.
// Reference: surrogate-validation-dh-r-validation.R -> surrogate-validation-dh-r-validation.json
//   (1) R's own Gauss-Legendre grid (Golub-Welsch nodes, linear / geometric pieces, 24 and 36 nodes a piece), written
//       independently of the page: log marginal likelihood, posterior means and SDs, posterior CDF at 3-4 points
//       per parameter, 12 datasets;
//   (2) nested adaptive integrate() over (beta, tau), 1 dataset;
//   (3) a Gibbs sampler of the full model (gamma_i, theta_i kept in), 2 datasets, compared within Monte-Carlo error.
// No R package fits this model without JAGS or Stan, so the reference is an independent implementation, not a package.
// Run: node --test hub/shared/tests/unit/surrogate-validation-dh-r-validation.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const require = createRequire(import.meta.url);
const E = require(path.join(root, 'shared/surrogate-daniels-hughes.js'));
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const fx = JSON.parse(readFileSync(path.join(here, 'surrogate-validation-dh-r-validation.json'), 'utf8'));

const TOL_LOGML = 1e-9;   // log marginal likelihood, absolute
const TOL_MOM = 1e-9;     // posterior means and SDs, in posterior SDs
const TOL_CDF = 1e-9;     // posterior CDF, absolute
const TOL_SELF = 1e-9;    // the page's quantiles put back through its own CDF
const Z_MAX = 4;          // Gibbs: Monte-Carlo standard errors
const PARS = ['alpha', 'beta', 'tau'];
const pairsOf = (c) => c.pairs.s.map((s, i) => ({ s, f: c.pairs.f[i], seF: c.pairs.seF[i], seS: c.pairs.seS[i], rho: c.pairs.rho[i] }));
const fitOf = (c) => E.fit({ pairs: pairsOf(c), alphaSD: c.alphaSD, betaSD: c.betaSD, tauPrior: c.tauPrior });
const worst = { logml: 0, mom: 0, cdf: 0, self: 0, z: 0 };
const fits = new Map();

test('fixture is broad', () => {
  assert.ok(fx.cases.length >= 12);
  assert.ok(fx.cases.some((c) => c.tauPrior.type === 'halfnormal') && fx.cases.some((c) => c.tauPrior.type === 'uniform'));
  assert.ok(fx.cases.some((c) => c.pairs.s.length === 3) && fx.cases.some((c) => c.pairs.s.length >= 20));
  assert.equal(fx.gibbs.length, 2); assert.equal(fx.nested.length, 1);
  for (const c of fx.cases) assert.ok(c.refCheck < 1e-10, `${c.id}: the R reference at 24 and 36 nodes differs by ${c.refCheck}`);
});

for (const c of fx.cases) {
  test(`${c.id}: page vs R quadrature`, () => {
    const r = fitOf(c); fits.set(c.id, r);
    assert.equal(r.ok, true, r.error);
    assert.ok(r.numericalError < 1e-7);
    const d0 = Math.abs(r.logMarginal - c.logMarginal); worst.logml = Math.max(worst.logml, d0);
    assert.ok(d0 <= TOL_LOGML, `log marginal likelihood: page ${r.logMarginal} R ${c.logMarginal}`);
    for (const p of PARS) {
      for (const q of ['mean', 'sd']) {
        const d = Math.abs(r[p][q] - c[p][q]) / c[p].sd; worst.mom = Math.max(worst.mom, d);
        assert.ok(d <= TOL_MOM, `${p} ${q}: page ${r[p][q]} R ${c[p][q]}`);
      }
      c[p].x.forEach((x, i) => {
        const d = Math.abs(r.cdf[p](x) - c[p].cdf[i]); worst.cdf = Math.max(worst.cdf, d);
        assert.ok(d <= TOL_CDF, `${p} CDF at ${x}: page ${r.cdf[p](x)} R ${c[p].cdf[i]}`);
      });
      // the reported quantiles are the roots of the CDF that R has just confirmed
      for (const [q, pr] of [['lower', 0.025], ['median', 0.5], ['upper', 0.975]]) {
        const d = Math.abs(r.cdf[p](r[p][q]) - pr); worst.self = Math.max(worst.self, d);
        assert.ok(d <= TOL_SELF, `${p} ${q}: CDF at the reported quantile is ${r.cdf[p](r[p][q])}, not ${pr}`);
      }
      assert.ok(r[p].lower < r[p].median && r[p].median < r[p].upper);
    }
    const iz = c.beta.x.length - 1;   // the last beta point is 0 (unless clipped): P(beta > 0)
    if (c.beta.x[iz] === 0) assert.ok(Math.abs(r.pBetaPositive - (1 - c.beta.cdf[iz])) <= TOL_CDF);
  });
}

for (const g of fx.gibbs) {
  test(`${g.id}: page vs Gibbs sampler of the full model (gamma_i not integrated out)`, () => {
    const r = fits.get(g.id) || fitOf(fx.cases.find((c) => c.id === g.id));
    PARS.forEach((p, i) => {
      const z = Math.abs(r[p].mean - g.gibbs.mean[i]) / g.gibbs.mcse[i]; worst.z = Math.max(worst.z, z);
      assert.ok(z <= Z_MAX, `${p} mean: page ${r[p].mean} Gibbs ${g.gibbs.mean[i]} (MC SE ${g.gibbs.mcse[i]}, z ${z.toFixed(2)})`);
      assert.ok(Math.abs(r[p].sd / g.gibbs.sd[i] - 1) < 0.05, `${p} SD: page ${r[p].sd} Gibbs ${g.gibbs.sd[i]}`);
    });
  });
}

for (const n of fx.nested) {
  test(`${n.id}: page vs nested adaptive integrate()`, () => {
    const r = fits.get(n.id) || fitOf(fx.cases.find((c) => c.id === n.id));
    assert.ok(Math.abs(r.logMarginal - n.logMarginal) <= 1e-7, `log marginal likelihood: page ${r.logMarginal} R ${n.logMarginal}`);
    for (const [p, v] of [['alpha', n.alphaMean], ['beta', n.betaMean], ['tau', n.tauMean]]) assert.ok(Math.abs(r[p].mean - v) <= 1e-7 * r[p].sd, `${p} mean: page ${r[p].mean} R ${v}`);
    assert.ok(Math.abs((1 - r.pBetaPositive) - n.pBetaNegative) <= 1e-7, `P(beta < 0): page ${1 - r.pBetaPositive} R ${n.pBetaNegative}`);
  });
}

test('the comparison can fail (a perturbed reference is rejected)', () => {
  const c = fx.cases[0], r = fits.get(c.id) || fitOf(c);
  assert.ok(Math.abs(r.beta.mean - (c.beta.mean + 1e-6 * c.beta.sd)) / c.beta.sd > TOL_MOM);
  assert.ok(Math.abs(r.cdf.tau(c.tau.x[1] * 1.00001) - c.tau.cdf[1]) > TOL_CDF);
});

test('invariance: rescaling the data and the priors together rescales the posterior', () => {
  const c = fx.cases[0], r = fits.get(c.id) || fitOf(c), a = 7, b = 0.01;   // s -> a s, f -> b f
  const p2 = pairsOf(c).map((p) => ({ s: a * p.s, f: b * p.f, seS: a * p.seS, seF: b * p.seF, rho: p.rho }));
  const r2 = E.fit({ pairs: p2, alphaSD: b * c.alphaSD, betaSD: (b / a) * c.betaSD, tauPrior: { type: 'uniform', max: b * c.tauPrior.max } });
  assert.equal(r2.ok, true);
  for (const q of ['mean', 'sd', 'lower', 'median', 'upper']) {
    assert.ok(Math.abs(r2.alpha[q] / b - r.alpha[q]) < 1e-7 * r.alpha.sd, `alpha ${q}`);
    assert.ok(Math.abs(r2.beta[q] * a / b - r.beta[q]) < 1e-7 * r.beta.sd, `beta ${q}`);
    assert.ok(Math.abs(r2.tau[q] / b - r.tau[q]) < 1e-7 * r.tau.sd, `tau ${q}`);
  }
  // within-trial correlation sign: flipping the sign of s flips rho and beta
  const p3 = pairsOf(c).map((p) => ({ s: -p.s, f: p.f, seS: p.seS, seF: p.seF, rho: -p.rho }));
  const r3 = E.fit({ pairs: p3, alphaSD: c.alphaSD, betaSD: c.betaSD, tauPrior: c.tauPrior });
  assert.ok(Math.abs(r3.beta.mean + r.beta.mean) < 1e-7 * r.beta.sd && Math.abs(r3.beta.lower + r.beta.upper) < 1e-7 * r.beta.sd);
  assert.ok(Math.abs(r3.pBetaPositive - (1 - r.pBetaPositive)) < 1e-8);
});

test('refusals and notes', () => {
  const P = pairsOf(fx.cases[0]);
  assert.match(E.fit({ pairs: P.slice(0, 2) }).error, /at least 3 trials/);
  assert.match(E.fit({ pairs: P.map((p) => ({ ...p, s: 1 })) }).error, /all equal/);
  assert.match(E.fit({ pairs: P.map((p, i) => (i ? p : { ...p, rho: 1 })) }).error, /strictly between -1 and 1/);
  assert.match(E.fit({ pairs: P.map((p, i) => (i ? p : { ...p, seS: 0 })) }).error, /positive standard errors/);
  assert.match(E.fit({ pairs: P, betaSD: 0 }).error, /prior SDs/);
  assert.match(E.fit({ pairs: P, tauPrior: { type: 'uniform', max: -1 } }).error, /upper limit/);
  assert.match(E.fit({ pairs: P, tauPrior: { type: 'gamma' } }).error, /uniform or halfnormal/);
  const lim = fits.get('tau-at-limit') || fitOf(fx.cases.find((c) => c.id === 'tau-at-limit'));
  assert.ok(lim.notes.some((n) => /presses against the upper limit/.test(n)));
  const k3 = fits.get('k3') || fitOf(fx.cases.find((c) => c.id === 'k3'));
  assert.ok(k3.notes.some((n) => /fewer than 5 trials/.test(n)));
  assert.deepEqual((fits.get('page-example') || fitOf(fx.cases[0])).notes, []);
  // a prior that is not vague in the data's units is called out
  const tight = E.fit({ pairs: P.map((p) => ({ ...p, f: 1000 * p.f, seF: 1000 * p.seF })), tauPrior: { type: 'uniform', max: 2000 } });
  assert.ok(tight.ok && tight.notes.some((n) => /beyond half its prior SD/.test(n)));
});

// ---- page wiring (same mock document as surrogate-bivariate-exact.test.mjs) ----
function page() {
  const ctx = {}; vm.createContext(ctx);
  for (const f of ['shared/surrogate-v1.js', 'shared/surrogate-bivariate.js', 'shared/surrogate-daniels-hughes.js', 'surrogate-validation/view.js']) vm.runInContext(read(f), ctx);
  const nodes = {};
  const node = (id) => (nodes[id] ||= { value: '', innerHTML: '', textContent: '', hidden: false, handlers: {}, addEventListener(e, fn) { this.handlers[e] = fn; } });
  const c = { document: { getElementById: node }, AlmSurrogate: ctx.AlmSurrogate, AlmSurrogateBivariate: ctx.AlmSurrogateBivariate, AlmSurrogateDH: ctx.AlmSurrogateDH, AlmSurrogateView: ctx.AlmSurrogateView };
  c.window = c; vm.createContext(c);
  for (const m of read('surrogate-validation/index.html').matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(m[1], c);
  return { c, node, view: ctx.AlmSurrogateView };
}

test('page: the 6-column format shows the Daniels-Hughes panel with the engine\'s numbers, and exports them', () => {
  const p = page(); p.node('btn-example-biv').handlers.click();
  assert.equal(p.node('dh-panel').hidden, false);
  const r = p.c.__lastSurrogateDH, ref = fx.cases.find((c) => c.id === 'page-example');
  assert.equal(r.ok, true); assert.equal(r.k, 10);
  // the page's defaults are the fixture's priors (SD 31.62 is the displayed rounding of sqrt(1000))
  assert.ok(Math.abs(r.beta.mean - ref.beta.mean) < 1e-5 * ref.beta.sd);
  const h = p.node('dh-result').innerHTML;
  assert.match(h, /Slope \(posterior median\)<\/span><span class="bv"[^>]*>0\.0194</);
  assert.match(h, /Uniform\(0, 2\)/); assert.match(h, /no MCMC/); assert.match(h, /not in the R script on this page/);
  const j = JSON.parse(p.view.exportJSON(p.c.__lastSurrogatePairs, p.c.__lastSurrogate, p.c.__lastSurrogateBivariate, r));
  assert.equal(j.danielsHughes.beta.median, r.beta.median); assert.equal(j.danielsHughes.priors.tau.max, 2);
  // a changed prior is used and shown
  p.node('dh-tau-max').value = '0.05'; p.node('dh-tau-max').handlers.change();
  assert.equal(p.c.__lastSurrogateDH.priors.tau.max, 0.05);
  assert.match(p.node('dh-result').innerHTML, /presses against the upper limit/);
  // an unusable prior is refused in words, with nothing stale left behind
  p.node('dh-prior-sd').value = '0'; p.node('dh-prior-sd').handlers.change();
  assert.equal(p.c.__lastSurrogateDH, null); assert.match(p.node('dh-result').innerHTML, /Not fitted: the prior SDs/);
});

test('page: the 4-column format has no Daniels-Hughes panel or export key; too few rows leave nothing stale', () => {
  const p = page(); p.node('btn-example').handlers.click();
  assert.equal(p.node('dh-panel').hidden, true); assert.equal(p.c.__lastSurrogateDH, null); assert.equal(p.node('dh-result').innerHTML, '');
  assert.ok(!/danielsHughes/.test(p.view.exportJSON(p.c.__lastSurrogatePairs, p.c.__lastSurrogate, null, p.c.__lastSurrogateDH)));
  p.node('btn-example-biv').handlers.click(); assert.ok(p.c.__lastSurrogateDH);
  p.node('f-data').value = 'A, -1, -0.1, 0.1, 0.2'; p.node('f-data').handlers.input();
  assert.equal(p.c.__lastSurrogateDH, null); assert.equal(p.node('dh-result').innerHTML, '');
});

test('page: footer and panel say what the check is (an independent R implementation, not a package)', () => {
  const h = read('surrogate-validation/index.html');
  assert.match(h, /fits the Bayesian Daniels-Hughes model/); assert.match(h, /no R package fits this model without JAGS or Stan/);
  assert.match(h, /src="\.\.\/shared\/surrogate-daniels-hughes\.js"/);
});

test('summary', () => {
  console.log(`Daniels-Hughes vs R: log marginal likelihood abs ${worst.logml.toExponential(2)}; means/SDs ${worst.mom.toExponential(2)} posterior SDs; CDF abs ${worst.cdf.toExponential(2)}; quantile self-check ${worst.self.toExponential(2)}; Gibbs worst z ${worst.z.toFixed(2)}`);
});
