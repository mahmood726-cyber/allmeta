// bayesian-ma: the main analysis (posterior for a fixed, typed or Paule-Mandel tau^2) against R.
// Reference: bayesian-ma-r-validation.R -> bayesian-ma-r-validation.json
//   tau^2 (PM): exact root of Q(tau^2) = k - 1, and metafor rma(method = "PM", tol 1e-12)
//   posterior:  conjugate formulas with qnorm / pnorm, and bayesmeta 3.5 cond.moment() on 5 datasets
// The page's functions are read out of bayesian-ma/index.html (posterior, normCDF), bayesian-ma/input-checks.js
// (interval mass) and shared/ma-core.js (Paule-Mandel); nothing is copied.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '../../../..');
const require = createRequire(import.meta.url);
const core = require(path.join(root, 'shared/ma-core.js'));
const html = fs.readFileSync(path.join(root, 'bayesian-ma/index.html'), 'utf8').replace(/\r\n/g, '\n');
const grab = (name) => {
  const a = html.indexOf('    function ' + name + '(');
  assert.ok(a > 0, name + ' not found in bayesian-ma/index.html');
  const b = html.indexOf('\n    }\n', a);
  return html.slice(a, b + 7);
};
const ctx = { Math, Number, globalThis: null };
ctx.globalThis = ctx; ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'bayesian-ma/input-checks.js'), 'utf8'), ctx);
vm.runInContext('var Z975 = ' + /var Z975 = ([0-9.]+);/.exec(html)[1] + ';\n' + grab('posterior') + grab('normCDF') + '\nthis.posterior = posterior; this.normCDF = normCDF;', ctx);

const R = JSON.parse(fs.readFileSync(path.join(here, 'bayesian-ma-r-validation.json'), 'utf8'));
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-300, Math.abs(b));

test('reference file: 36 datasets x 3 tau^2 modes', () => {
  assert.equal(R.cases.length, 108);
  assert.equal(R.cases.filter((c) => c.bayesmeta).length, 5);
});

let worst = { tau2: 0, post: 0, p: 0 };
for (const c of R.cases) {
  test(`${c.id} (k = ${c.est.length}, prior N(${c.mu0}, ${c.tau0}^2))`, () => {
    const vi = c.se.map((s) => s * s), studies = c.est.map((est, i) => ({ est, v: vi[i] }));
    // Paule-Mandel: the exact root, and metafor's (iterated to 1e-12)
    const pm = c.est.length < 2 ? 0 : core.tau2PM(c.est, vi);
    if (c.tau2PM === 0) assert.equal(pm, 0, 'tau^2 (PM) is 0 when Q <= k - 1');
    else {
      assert.ok(rel(pm, c.tau2PM) <= 1e-10, `tau^2 (PM): page ${pm}, exact root ${c.tau2PM}`);
      assert.ok(rel(pm, c.tau2PM_metafor) <= 1e-8, `tau^2 (PM): page ${pm}, metafor ${c.tau2PM_metafor}`);
      worst.tau2 = Math.max(worst.tau2, rel(pm, c.tau2PM));
    }
    const tau2 = c.mode === 'PM' ? pm : c.tau2;
    const post = ctx.posterior(studies, c.mu0, c.tau0, tau2);
    const sdTol = 1e-11 * c.sd + 1e-13 * Math.abs(c.mu);   // exact formulas: rounding only
    for (const [got, want, what] of [[post.mu, c.mu, 'posterior mean'], [post.lo, c.lo, '95% lower'], [post.hi, c.hi, '95% upper']]) {
      assert.ok(Math.abs(got - want) <= 4 * sdTol + (c.mode === 'PM' ? 1e-8 * c.sd : 0), `${what}: page ${got}, R ${want}`);
      worst.post = Math.max(worst.post, Math.abs(got - want) / c.sd);
    }
    assert.ok(rel(post.sd, c.sd) <= 1e-9, `posterior SD: page ${post.sd}, R ${c.sd}`);
    // Tail and ROPE probabilities are checked at R's posterior, so that the comparison is of the normal CDF and the
    // interval-mass rule only: absolute 1e-15 or relative 1e-9, whichever is larger (far tails included).
    const pLess = ctx.normCDF((c.threshold - c.mu) / c.sd);
    const pInside = ctx.BayesInput.intervalMass((-c.rope - c.mu) / c.sd, (c.rope - c.mu) / c.sd, ctx.normCDF);
    for (const [got, want, what] of [[pLess, c.pLess, 'P(theta < threshold)'], [pInside, c.pInside, 'P(|theta| < ROPE)']]) {
      assert.ok(Math.abs(got - want) <= Math.max(2e-15, 1e-9 * want), `${what}: page ${got}, R pnorm ${want}`);
      worst.p = Math.max(worst.p, Math.abs(got - want));
    }
    if (c.bayesmeta) {   // package reference: bayesmeta's conditional posterior moments at the same tau
      assert.ok(Math.abs(post.mu - c.bayesmeta.mean) <= 1e-8 * c.sd, `posterior mean: page ${post.mu}, bayesmeta ${c.bayesmeta.mean}`);
      assert.ok(rel(post.sd, c.bayesmeta.sd) <= 1e-8, `posterior SD: page ${post.sd}, bayesmeta ${c.bayesmeta.sd}`);
    }
  });
}
test('largest differences (printed for the record)', () => {
  console.log('bayesian-ma vs R: tau2(PM) rel ' + worst.tau2.toExponential(2) + '; posterior mean/limits ' + worst.post.toExponential(2) + ' posterior SDs; probabilities abs ' + worst.p.toExponential(2));
});
