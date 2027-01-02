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

test('a steep but finite slope is not the boundary (dat.raudenbush1985 on weeks: metafor Wald p 0.236)', () => {
  const ref = JSON.parse(readFileSync(path.join(root, 'validation/location-scale-lrt/reference.json'), 'utf8'));
  const cs = Array.isArray(ref) ? ref : (ref.cases || Object.values(ref));
  const c = cs.find(x => x.id === 'dat.raudenbush1985 weeks'), Xr = c.x.map(a => [1, a]);
  const f = LS.fit(c.y, c.v, Xr, Xr);
  assert.equal(f.boundary, false);
  assert.ok(f.zeroTau2 > 0, 'tau2 is tiny in the late studies, and that alone must not hide the estimate');
  assert.ok(f.alphaSE.every(s => Number.isFinite(s) && s < 10));
  const e = cs.find(x => x.id === 'simulated 21'), Xe = e.x.map(a => [1, a]);
  assert.equal(LS.fit(e.y, e.v, Xe, Xe).boundary, true);
});

test('the boundary verdict does not depend on the unit of the moderator', () => {
  const ref = JSON.parse(readFileSync(path.join(root, 'validation/location-scale-lrt/reference.json'), 'utf8')).cases;
  for (const [id, edge] of [['dat.raudenbush1985 weeks', false], ['simulated 21', true], ['varying_scale', false]]) {
    const c = ref.find(x => x.id === id);
    for (const m of [1e-4, 1e-3, 1, 1000]) { const Xm = c.x.map(a => [1, a * m]); assert.equal(LS.fit(c.y, c.v, Xm, Xm).boundary, edge, id + ' x ' + m); }
  }
});
