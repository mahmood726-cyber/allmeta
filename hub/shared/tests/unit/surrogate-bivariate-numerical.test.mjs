// Synthetic numerical stress input from the PR #1004 review, not clinical data.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const B = require('../../../../shared/surrogate-bivariate.js');
const S = require('../../../../shared/surrogate-v1.js');
const V = require('../../../../surrogate-validation/view.js');
const pairs = [0, 1, 2, 3].map((s, i) => ({ label: 'ABCD'[i], s, f: 2 * s, seS: 1e-7, seF: 1e-7, rho: 0 }));

for (const method of ['reml', 'ml']) for (const ci of [true, false]) {
  test(`ill-conditioned ${method} fit is refused (ci=${ci})`, () => {
    const r = B.fit({ pairs, method, ci });
    // Equal isotropic sampling variances: the fitted covariance eigenvalue along
    // (1,2) is 5 * sum((s-mean(s))^2) / df - se^2; the other is zero.
    const df = method === 'reml' ? pairs.length - 1 : pairs.length;
    const ss = 5 / df - pairs[0].seS ** 2 / 5;
    assert.equal(r.ok, false, `unreliable success: psi.ss=${r.psi?.ss} (closed form ${ss}), SE=${r.mu?.seS} (closed form ${Math.sqrt((ss + 1e-14) / 4)})`);
    assert.match(r.error, /numerically unreliable/i);
    assert.equal(r.psi, undefined);
    assert.equal(r.logLik, undefined);
  });
}

test('page clears a previous bivariate fit and excludes unreliable results from JSON', () => {
  const nodes = {};
  const node = id => (nodes[id] ||= { value: '', innerHTML: '', textContent: '', handlers: {}, addEventListener(e, fn) { this.handlers[e] = fn; } });
  const c = { document: { getElementById: node }, AlmSurrogate: S, AlmSurrogateBivariate: B, AlmSurrogateView: V };
  c.window = c;
  vm.createContext(c);
  const html = fs.readFileSync(new URL('../../../../surrogate-validation/index.html', import.meta.url), 'utf8');
  for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(m[1], c);
  node('btn-example-biv').handlers.click();
  assert.equal(c.__lastSurrogateBivariate.reml.ok, true);
  node('f-data').value = pairs.map(p => [p.label, p.s, p.f, p.seF, p.seS, p.rho].join(',')).join('\n');
  node('f-data').handlers.input();
  assert.equal(c.__lastSurrogateBivariate, null);
  assert.match(node('biv-result').innerHTML, /Not fitted:.*numerically unreliable/i);
  assert.doesNotMatch(node('biv-result').innerHTML, /class="bv"/);
  // The separate moment analysis may still export, but no failed bivariate fit may leak into it.
  const exported = JSON.parse(V.exportJSON(c.__lastSurrogatePairs, c.__lastSurrogate, c.__lastSurrogateBivariate));
  assert.equal(exported.bivariate, undefined);
});
