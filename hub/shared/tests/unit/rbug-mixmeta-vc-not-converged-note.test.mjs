// mixmeta 1.2.2 register row 72: the variance-components estimator that stops at its iteration limit returns the
// coefficients of the PREVIOUS between-study covariance beside the last one. multivariate-ma copies the iteration
// (and the limit of 100) on purpose, so the numbers stay; the note must say what the mean belongs to.
// Reference: mixmeta(method = "vc") in webR (R 4.5.1) and GLS at the printed Psi.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.AlmMultivariate = require('../../../../shared/multivariate-ma.js');
const E = require('../../../../multivariate-ma/estimators.js');
const near = (a, b, t) => assert.ok(Math.abs(a - b) < t, `${a} against ${b}`);

const ROWS = [{"y":[-0.06086351379061216,-0.13139757762522203],"v":[0.024984771506017592,0.1710312383346802],"cov":0.03268476866287729,"r":0.5},{"y":[-0.032856452446721696,-0.47842357415398645],"v":[0.24293683619216128,0.09058483976989569],"cov":0.07417276181434854,"r":0.5},{"y":[-0.22857172058978537,-0.634475331216652],"v":[0.026080716243341323,0.2016952625851164],"cov":0.03626415899724079,"r":0.5},{"y":[-0.09582283728389258,0.1881274628655075],"v":[0.14948862432535578,0.01612131476473069],"cov":0.02454563691624052,"r":0.5},{"y":[-0.0830357991463346,-0.10098548117526225],"v":[0.017673387784776406,0.1640591695568256],"cov":0.026923416031524317,"r":0.5},{"y":[-0.07561114587460412,-0.3387935544340513],"v":[0.017848751564287734,0.1562827719898685],"cov":0.026407633228980352,"r":0.5}];

test('numbers are those of mixmeta, which are not the GLS mean at the covariance shown', () => {
  const f = E._fitVC(ROWS);
  assert.equal(f.converged, false);
  near(f.mu[0], -0.08507755672, 1e-6); near(f.mu[1], -0.126544608, 1e-6);          // mixmeta
  assert.ok(Math.abs(f.mu[1] - 0.01861182007) > 0.1);                       // GLS at the printed Psi
});

test('the note of a fit that did not converge says which covariance the mean belongs to', () => {
  assert.match(E.describe('VC', { floored: 0, negeigen: 0, niter: 100, converged: false }), /NOT converged .*mean .* previous iteration/);
  assert.doesNotMatch(E.describe('VC', { floored: 0, negeigen: 0, niter: 7, converged: true }), /previous iteration/);
});
