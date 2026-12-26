// HTA validateSurrogateEndpoint (no panel calls it): the strength of the correlation was read from r, the verdict from
// r squared, so r = -0.99 was "Weak" and "Validated surrogate" at once. Two pairs of values were always "validated", and
// values left over in the longer list were dropped without a message.
// Expected correlations: R, cor(c(1,2,3,4,5), c(10,8.1,6,3.9,2.2)) = -0.9993884; closed form for the rest.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../../../../HTA/src/engine/frontierMeta.js', import.meta.url), 'utf8');
const names = ['validateSurrogateEndpoint(surrogateData', '_analyzeCorrelation(surrogateValues', '_assessSTE(surrogateData', '_assessSurrogateValidity(validation'];
const method = head => { const i = src.search(new RegExp('^    ' + head.replace(/[(]/g, '\\('), 'm')), m = /^    \}\r?$/m.exec(src.slice(i)); return src.slice(i, i + m.index + 5); };
const O = vm.runInNewContext(`new (class { ${names.map(method).join('\n')} })()`, {});
const run = (x, y) => O.validateSurrogateEndpoint({ endpoint: 's', values: x }, { endpoint: 'c', values: y });
const X = [1, 2, 3, 4, 5], Y = [10, 8.1, 6, 3.9, 2.2];

test('a strong negative correlation is strong, with its direction, and the two verdicts agree', () => {
  const a = run(X, Y), b = run(X, Y.map(v => -v));
  assert.ok(Math.abs(a.correlationAnalysis.correlation + 0.9993884) < 1e-6, String(a.correlationAnalysis.correlation));
  assert.equal(a.correlationAnalysis.interpretation, 'Strong');
  assert.equal(a.correlationAnalysis.direction, 'negative');
  assert.equal(b.correlationAnalysis.interpretation, 'Strong');
  assert.equal(b.correlationAnalysis.direction, 'positive');
  assert.equal(a.validityAssessment.validity, b.validityAssessment.validity);
});
test('a weak correlation is weak in either direction', () => {
  // x - mean = -2..2, y - mean = -1, 2, -1, -1, 1 : r = 1 / sqrt(10 * 8) = 0.1118
  for (const s of [1, -1]) {
    const r = run(X, [-1, 2, -1, -1, 1].map(v => s * v));
    assert.ok(Math.abs(r.correlationAnalysis.correlation - s / Math.sqrt(80)) < 1e-12);
    assert.equal(r.correlationAnalysis.interpretation, 'Weak');
    assert.equal(r.validityAssessment.validity, 'Not validated');
  }
});
for (const [what, x, y, why] of [['two pairs', [1, 2], [3, 9], /fewer than 3/], ['different lengths', X, [1, 2, 3], /same number/],
  ['a constant endpoint', X, [4, 4, 4, 4, 4], /does not vary/], ['a missing value', X, [1, 2, NaN, 4, 5], /missing/]]) {
  test(`${what}: not assessable`, () => {
    const r = run(x, y);
    assert.equal(r.validityAssessment.validity, 'Not assessable');
    assert.equal(r.correlationAnalysis.correlation, null);
    assert.match(r.correlationAnalysis.interpretation, why);
  });
}
