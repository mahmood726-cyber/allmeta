import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const D = require('../../../../correlation-ma/dep-core.js');

// Synthetic optimizer diagnostic from the PR #996 review, not research findings.
// Native metafor 5.2-1, rma.mv(..., sigma2=c(0, NA)), independently verified.
const r = [.256, -.133, -.501, -.550, .086, .192, .680, .199, .172, .322,
  -.328, -.531, .326, -.018, -.154, .195, -.368, .831, -.059];
const n = [1759, 816, 308, 1310, 265, 702, 478, 271, 1221, 1460,
  155, 1551, 1470, 1073, 267, 1973, 455, 258, 180];
const studies = r.map((r, i) => ({ label: 'e' + i, r, n: n[i], study: String(i === 18 ? 9 : i) }));

test('one repeated study: REML selects the better zero-between boundary', () => {
  for (const input of [studies, studies.slice().reverse()]) {
    const fit = D.analyse(input);
    assert.equal(fit.clusters, 18);
    assert.ok(fit.logLik >= -11.65675773 - 1e-7,
      `inferior REML fit: logLik=${fit.logLik}, sigma2=${fit.sigma2}`);
    assert.equal(fit.sigma2[0], 0);
    assert.ok(Math.abs(fit.sigma2[1] - .21118739) < 1e-6);
    assert.equal(fit.I2[0], 0);
    assert.ok(Math.abs(fit.r - .050300) < 1e-6);
  }
});

test('exported R checks both variance boundaries and compares candidate likelihoods', () => {
  const script = D.rScript(studies, D.analyse(studies));
  assert.match(script, /sigma2 = c\(0, NA\)/);
  assert.match(script, /sigma2 = c\(NA, 0\)/);
  assert.match(script, /sigma2 = c\(0, 0\)/);
  assert.match(script, /sigma2\.init/);
  assert.match(script, /which\.max/);
  assert.match(script, /logLik/);
});
