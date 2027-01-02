// Location-scale model: an interior maximum whose likelihood stays flat out to tau2 = 0 in one group.
// dat.laopaiboon2015 (metadat; log risk ratios), location and scale on diag.ab (1 = acute bronchitis). With a 0/1
// moderator the model is two separate random-effects models. The ab = 1 group (k = 6, Q = 7.26 on 5 df) has ML
// tau2 = 0.0157, a true maximum, but its log-likelihood there is only 0.0018 above tau2 = 0. So alpha1 = -4.077
// (SE 11.14) is an estimate whose 95% profile-likelihood interval is (-infinity, 0.69]: 2 x drop to -infinity 0.0036,
// to +infinity 4.96 (grid profile in round5-precision-2027-01-02/lao.cjs). The engine must report the open side and
// the page must say that the SE and Wald p do not measure precision.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const LS = require(path.join(root, 'shared/location-scale.js'));

const y = [-0.405465108108165, 2.4542482093495, -0.659513941201409, -0.70144598337464, -0.373513508301562, 1.06875932551843, 0.326421900767711, 0.060624621816435, -0.527086144637771, -1.6094379124341, 0.916290731874155, -1.67843078392105, -0.464888528578965, 0.133531392624523, 1.89184292778504];
const v = [0.354166666666667, 0.517263161694371, 0.0318327260383385, 0.283402203856749, 0.305807400147023, 0.606951871657754, 0.317036075036075, 0.459558823529412, 0.500810858452318, 1.12, 0.62, 2.33095238095238, 1.45395081109367, 0.256296449215524, 0.533208020050125];
const ab = [1, 0, 1, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0];
const X = ab.map(a => [1, a]);

test('interior maximum with an open lower side is reported', () => {
  const f = LS.fit(y, v, X, X);
  assert.equal(f.boundary, false);
  assert.ok(Math.abs(f.alpha[1] - (-4.0772)) < 2e-3 && Math.abs(f.alphaSE[1] - 11.137) < 0.05, f.alpha[1] + ' ' + f.alphaSE[1]);
  assert.ok(f.alphaOpen && f.alphaOpen[0] === null && f.alphaOpen[1], 'alphaOpen present');
  assert.equal(f.alphaOpen[1].lower, true);
  assert.equal(f.alphaOpen[1].upper, false);
  assert.ok(Math.abs(f.alphaOpen[1].dropLower - 0.003636) < 2e-5, 'drop to -inf ' + f.alphaOpen[1].dropLower);
  assert.ok(Math.abs(f.alphaOpen[1].dropUpper - 4.961) < 5e-3, 'drop to +inf ' + f.alphaOpen[1].dropUpper);
});
test('the same answer with the moderator coded the other way round (open upper side) and rescaled', () => {
  const X2 = ab.map(a => [1, 10 * (1 - a)]), f = LS.fit(y, v, X2, X2);
  assert.equal(f.alphaOpen[1].upper, true);
  assert.equal(f.alphaOpen[1].lower, false);
  assert.ok(Math.abs(f.alphaOpen[1].dropUpper - 0.003636) < 2e-5);
});
test('a well-determined scale slope has no open side', () => {
  const x = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], vv = [0.04, 0.05, 0.03, 0.06, 0.04, 0.05, 0.03, 0.06, 0.04, 0.05];
  const wide = x.map((a, i) => 0.2 + 0.03 * a + [0.9, -0.8, 0.7, -0.9, 0.6, -0.7, 0.8, -0.6, 0.9, -0.8][i]);
  const f = LS.fit(wide, vv, x.map(a => [1, a]), x.map(a => [1, a]));
  assert.equal(f.alphaOpen[1].lower, false); assert.equal(f.alphaOpen[1].upper, false);
});
test('the meta-regression page explains an open side', () => {
  const html = readFileSync(path.join(root, 'meta-regression/index.html'), 'utf8');
  assert.match(html, /ls\.alphaOpen\[1\]/);
  assert.match(html, /profile-likelihood interval has no limit on that side/);
});
