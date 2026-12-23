// Adversarial PR #1004 inputs are numerical stress cases, not clinical records.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const B = require('../../../../shared/surrogate-bivariate.js');
const read = (name) => fs.readFileSync(new URL('../../../../' + name, import.meta.url), 'utf8');
const pairs = (rows) => rows.map(([s, f, seF, seS, rho], i) => ({ label: 'T' + i, s, f, seS, seF, rho }));
const boundary = pairs([
  [0.2569, -0.1656, 0.1074, 0.0114, 0.4283],
  [-0.0669, 0.4485, 2.2609, 3.0424, 0.0742],
  [0.7785, -1.2263, 0.0313, 1.2696, 0.4354],
  [-0.4926, 1.9215, 0.0104, 0.0259, -0.4102],
  [0.0956, 0.5973, 0.056, 0.7534, 0.1049],
  [-2.0075, 0.8927, 2.3951, 0.028, 0.6745],
]);
const disconnected = pairs([
  [-0.1229, 0.272, 1.5108, 0.0265, -0.0146],
  [-0.4283, 0.1513, 0.0101, 0.0107, 0.1272],
  [-0.1148, -0.763, 0.7, 0.3076, 0.7199],
  [-0.8126, 0.7611, 0.0175, 2.6565, 0.3795],
]);
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, `${a} vs ${b}`);

test('REML searches the better rank-one boundary in either outcome order', () => {
  const a = B.fit({ pairs: boundary, ci: false });
  const b = B.fit({ pairs: boundary.map(p => ({ ...p, s: p.f, f: p.s, seS: p.seF, seF: p.seS })), ci: false });
  assert.equal(a.ok, true); assert.equal(b.ok, true);
  near(a.logLik, -17.72333471); // independently evaluated in R in the review
  near(a.logLik, b.logLik);
  assert.equal(a.rho, -1); assert.equal(a.r2, 1);
  near(a.psi.ss, b.psi.ff); near(a.psi.ff, b.psi.ss); near(a.psi.sf, b.psi.sf);
});

test('ML interval encloses all supported regions, including re-entry at positive rho', () => {
  const r = B.fit({ pairs: disconnected, method: 'ml' });
  const D = B._prep(disconnected);
  const nll = -r.logLik - D.k * (Math.log(D.cs) + Math.log(D.cf));
  const lr = rho => 2 * (B._profile(D, false, rho).f - nll);
  near(lr(1), 0.63568311);
  assert.ok(lr(0) > 3.841458820694124, 'the supported set really is disconnected');
  assert.equal(r.ci.rho[0], -1);
  assert.equal(r.ci.rho[1], 1, 'supported positive boundary must not be discarded');
  assert.match(r.ci.note, /enclos.*disconnected/i);
  const ctx = {}; vm.createContext(ctx); vm.runInContext(read('surrogate-validation/view.js'), ctx);
  assert.match(ctx.AlmSurrogateView.bivariate(r, r), /enclos.*disconnected/i);
  const exported = JSON.parse(ctx.AlmSurrogateView.exportJSON(disconnected, { ok: true }, { ml: r }));
  assert.equal(exported.bivariate.ml.ci.rho[1], 1);
  assert.match(exported.bivariate.ml.ci.note, /enclos.*disconnected/i);
  const flipped = B.fit({ pairs: disconnected.map(p => ({ ...p, s: -p.s, rho: -p.rho })), method: 'ml' });
  near(flipped.ci.rho[0], -r.ci.rho[1]); near(flipped.ci.rho[1], -r.ci.rho[0]);
});

test('capability documentation acknowledges metafor correlation profile intervals', () => {
  for (const file of ['shared/surrogate-bivariate.js', 'surrogate-validation/validate/bivariate-exact.R']) {
    const text = read(file);
    assert.ok(!/mvmeta and (?:rma\.mv do not give|metafor do not report)/.test(text), file);
    assert.match(text, /confint\(fit, rho\s*=\s*1\)/);
  }
});
