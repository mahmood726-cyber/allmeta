const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../../shared/ma-core.js');
const M = require('../../shared/multiplicative-nma.js');
test('F22: downloaded R script does not compare unavailable AIC numbers', () => {
  const rows = [1, 1, 1].map(yi => ({trtA:'A', trtB:'B', yi, sei:1}));
  const script = require('../../multiplicative-nma/rcheck.js').buildScript({rows, treatments:['A','B'], page:M.fit(rows, ['A','B'])});
  assert.ok(!script.includes('chk("AIC additive"'), 'unavailable AIC must not enter the numerical gate');
  assert.match(script, /AIC comparison unavailable/);
});
test('F22: network page handles degenerate likelihood separately from df-zero fallback', () => {
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../multiplicative-nma/index.html'), 'utf8');
  assert.match(html, /res.prefer === "degenerate"/);
  assert.match(html, /likelihood is degenerate/);
});
test('F22: exact positive-df fit has no finite likelihood comparison', () => {
  const fit = M.fit([1, 1, 1].map(yi => ({ trtA: 'A', trtB: 'B', yi, sei: 1 })), ['A', 'B']);
  assert.equal(fit.ok, true);
  assert.equal(fit.df, 2);
  assert.equal(fit.Q, 0);
  assert.equal(fit.phi, 0, 'do not floor UWLS dispersion');
  assert.equal(fit.prefer, 'degenerate');
  for (const value of [fit.aicDiff, fit.multiplicative.aic, fit.multiplicative.logLik, fit.additive.aic, fit.additive.logLik]) assert.equal(value, null);
});
test('F22: df-zero fallback and nonzero-residual comparisons retain their contracts', () => {
  const row = yi => ({ trtA: 'A', trtB: 'B', yi, sei: 1 });
  const zero = M.fit([row(1)], ['A', 'B']);
  assert.equal(zero.prefer, 'not-estimable');
  assert.equal(zero.phi, 1);
  const regular = M.fit([row(1), row(2), row(3)], ['A', 'B']);
  assert.ok(Number.isFinite(regular.aicDiff));
  assert.notEqual(regular.prefer, 'degenerate');
});
