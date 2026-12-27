// Outcomes far from zero. The likelihood does not depend on a constant added to every outcome (the intercept
// absorbs it), so the fit of y + c must equal the fit of y with the intercept moved by c. The page's engines
// formed y'Py from the raw outcomes and lost the digits: near 1e6 (sampling variances about 0.03) the
// log-likelihood was wrong in the first decimal and the fit was reported as not converged; near 1e8 it was
// wrong by hundreds. Data are generated here; they are not research data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Crossed = require('../../../../shared/crossed-ma.js');
const Struct = require('../../../../crossed-ma/struct.js');

let seed = 1;
const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const yi = [], vi = [], A = [], B = [], inner = [], outer = [], year = [];
for (let i = 0; i < 24; i++) {
  yi.push(+(rnd() * 0.6).toFixed(3)); vi.push(+(0.02 + rnd() * 0.03).toFixed(4));
  A.push('a' + (i % 6)); B.push('b' + (i % 4)); inner.push('x' + (i % 3)); outer.push('s' + Math.floor(i / 3));
  year.push(2000 + (i % 7));
}
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);

for (const method of ['REML', 'ML']) for (const mods of [undefined, { year }]) for (const offset of [1e4, 1e6, 1e8]) {
  const label = `${method}${mods ? ' with a moderator' : ''}, outcomes near ${offset}`;
  // the representation error of y + offset itself is about offset * 1e-16
  const tol = Math.max(1e-7, offset * 3e-15);

  test(`crossed and nested terms: ${label}`, () => {
    const input = (y) => ({ yi: y, vi, mods, method, terms: ['A', 'B'], columns: { A, B }, profile: false });
    const base = Crossed.fit(input(yi)), far = Crossed.fit(input(yi.map((v) => v + offset)));
    assert.equal(far.converged, true, 'converged');
    near(far.logLik, base.logLik, tol, 'logLik');
    near(far.beta[0] - offset, base.beta[0], tol * 10, 'intercept');
    base.sigma2.forEach((s, k) => near(far.sigma2[k], s, tol, 'sigma2 ' + k));
    base.se.forEach((s, k) => near(far.se[k], s, tol * (k ? 1 : 1e3), 'se ' + k));
    near(far.QE.statistic, base.QE.statistic, tol * 1e3, 'QE');
  });

  if (!mods) for (const struct of ['ID', 'CS', 'UN', 'SPEXP']) test(`covariance structure ${struct}: ${label}`, () => {
    const input = (y) => ({ yi: y, vi, inner, outer, struct, method, coords: struct === 'SPEXP' ? inner.map((l) => [+l.slice(1)]) : undefined });
    const base = Struct.fit(input(yi)), far = Struct.fit(input(yi.map((v) => v + offset)));
    assert.equal(far.converged, base.converged, 'converged');
    near(far.logLik, base.logLik, tol * 10, 'logLik');
    near(far.beta[0] - offset, base.beta[0], tol * 100, 'mean');
    near(far.QE.statistic, base.QE.statistic, tol * 1e3, 'QE');
  });
}
