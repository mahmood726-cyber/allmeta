// RoBMA 5.0.0 register, class F5 (the same Bayes factor shown differently in two places).
// bayesian-ma, full Bayesian fit: the Bayes-factor table prints a BF (4 significant digits, from the full log) and,
// in the next row, its log rounded to 6 SIGNIFICANT digits. For a large log the two rows contradict each other:
// y = (-1000, 1000), se = 1 gives "BF for tau = 0  1.317e-433065" above "log BF for tau = 0  -997169", and
// exp(-997169) is 9.86e-433066.
// Reference (python/numpy, Gauss-Legendre on the tau scale; tau ~ half-normal(0.5), mu ~ N(0, 16)):
//   y = (-1000, 1000), se 1:        log BF(tau = 0) = -997168.7385174354  (page -997168.7383052; its grid is coarser 50 prior SDs out)
//   40 studies at +-50, se 0.01:    log BF(tau = 0) = -499999089.385821
//   40 precise concordant studies:  log BF(mu = 0)  = -183.7537654910766
// Run: node --test hub/shared/tests/unit/robma-bench-c-fix-bayesian-ma-logbf-digits.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const BF = createRequire(import.meta.url)(path.join(ROOT, 'bayesian-ma/bayes-full.js'));
const rep = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const fit = (y, se) => BF.fit(y.map((v, i) => ({ y: v, se: se[i] })), { tauPrior: { type: 'halfnormal', scale: 0.5 }, muPrior: { type: 'normal', mean: 0, sd: 4 } });
const cell = (html, name) => html.split('<th scope="row">' + name + '</th><td>')[1].split('</td>')[0];
// log10 of a BF cell ("1.317e-433065" or a plain number)
const log10Of = (s) => { const m = /^(\d\.\d{3})e([+-]\d+)$/.exec(s); return m ? Math.log10(Number(m[1])) + Number(m[2]) : Math.log10(Number(s)); };

const CASES = [
  ['y = (-1000, 1000), se 1', [-1000, 1000], [1, 1], 'tau = 0', -997168.7385174354, 1e-3],
  ['40 studies at +-50, se 0.01', rep(40, (i) => (i % 2 ? 1 : -1) * 50), rep(40, () => 0.01), 'tau = 0', -499999089.385821, 1e-3],
  ['40 precise concordant studies', rep(40, (i) => 0.8 + 0.001 * (i % 5)), rep(40, () => 0.01), 'mu = 0', -183.7537654910766, 1e-3],
];
for (const [id, y, se, which, ref, tol] of CASES) {
  test(`${id}: the printed log BF for ${which} reproduces the printed BF`, () => {
    const html = BF.renderHTML(fit(y, se), []);
    const bf = cell(html, 'BF for ' + which), lg = Number(cell(html, 'log BF for ' + which));
    assert.ok(Math.abs(lg - ref) <= tol, `log BF shown ${lg}, reference ${ref}`);
    // the two rows are the same number: log10(BF shown) = (log BF shown) / ln 10 to the BF's 4 digits
    assert.ok(Math.abs(log10Of(bf) - lg / Math.LN10) < 5e-4, `BF shown ${bf} (log10 ${log10Of(bf)}), log BF shown ${lg} (log10 ${lg / Math.LN10})`);
  });
}
test('small logs keep their 6 significant digits (exact null, k = 3: reference 0.17298766777236363 and 1.8763476290189445)', () => {
  const html = BF.renderHTML(fit([0, 0, 0], [1, 1, 1]), []);
  assert.equal(cell(html, 'log BF for tau = 0'), '0.172988'); assert.equal(cell(html, 'log BF for mu = 0'), '1.87635');
  assert.equal(cell(html, 'log marginal likelihood'), '-4.87571');   // reference -4.875713416441695
});
