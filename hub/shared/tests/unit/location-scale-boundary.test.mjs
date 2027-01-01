// Location-scale model: when the fitted tau2 is 0 in some studies, log tau2 has no finite coefficient. The engine must say so
// (boundary, zeroTau2) and the meta-regression page must not print the point where the search stopped as an estimate.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const LS = require(path.join(root, 'shared/location-scale.js'));

// deterministic data: effects exactly on a line (no heterogeneity at all), and a clearly heterogeneous set
const x = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], v = [0.04, 0.05, 0.03, 0.06, 0.04, 0.05, 0.03, 0.06, 0.04, 0.05];
const X = x.map(a => [1, a]);
const flat = x.map((a, i) => 0.2 + 0.03 * a + [0.01, -0.01, 0.005, -0.005, 0, 0.01, -0.01, 0.005, -0.005, 0][i]);
const wide = x.map((a, i) => 0.2 + 0.03 * a + [0.9, -0.8, 0.7, -0.9, 0.6, -0.7, 0.8, -0.6, 0.9, -0.8][i]);

test('homogeneous data: the fit reports the boundary instead of a finite log tau2 coefficient', () => {
  const f = LS.fit(flat, v, X, X);
  assert.equal(f.boundary, true);
  assert.equal(f.zeroTau2, 10);
  assert.ok(Math.max(...f.tau2) < 1e-10 * Math.min(...v));
  assert.ok(Math.abs(f.beta[1] - 0.03) < 0.01, 'the location fit is unaffected');
});
test('heterogeneous data: no boundary, finite coefficients and standard errors', () => {
  const f = LS.fit(wide, v, X, X);
  assert.equal(f.boundary, false);
  assert.equal(f.zeroTau2, 0);
  assert.ok(f.alpha.every(Number.isFinite) && f.alphaSE.every(s => Number.isFinite(s) && s > 0 && s < 100));
});
test('the meta-regression page does not print alpha or a Wald p at the boundary', () => {
  const html = readFileSync(path.join(root, 'meta-regression/index.html'), 'utf8');
  assert.match(html, /ls\.boundary === true/);
  assert.match(html, /no finite estimate \(fitted τ² is 0 in /);
  assert.match(html, /lsEdge \? "not available \(τ² = 0 boundary\)" : pTxt\(pA1\)/);
});
