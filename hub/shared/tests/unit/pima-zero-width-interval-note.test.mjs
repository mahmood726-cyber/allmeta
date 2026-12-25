// prediction-interval-ma: three identical studies (y 0.5, SE 0.1) gave the Sidik-Jonkman row a prediction interval
// and a confidence interval of zero width ("0.5000 to 0.5000") with no remark, beside rows with a wide interval.
// Reference (exact): the SJ variance of the average is sum w (y - mu)^2 / ((k - 1) sum w), which is 0 when every y
// equals mu. The numbers are unchanged; the page now names the rows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const K = require('../../../../prediction-interval-ma/page-kit.js');
const P = require('../../../../shared/pima.js');
const page = readFileSync(new URL('../../../../prediction-interval-ma/index.html', import.meta.url), 'utf8');
const ORDER = ['HTS', 'HK', 'SJ', 'KR', 'APX'];
const fit = (y, se) => { const res = {}; for (const m of ORDER) { try { res[m] = P.pima(y, se, { method: m, alpha: 0.05 }); } catch (e) { /* not available */ } } return res; };

test('engine: identical studies give Sidik-Jonkman limits that are equal (pinned, unchanged)', () => {
  const r = P.pima([0.5, 0.5, 0.5], [0.1, 0.1, 0.1], { method: 'SJ', alpha: 0.05 });
  assert.equal(r.lci, r.uci); assert.equal(r.lpi, r.upi); assert.equal(r.muhat, 0.5);
});

test('the page kit names the methods with a zero-width interval', () => {
  assert.equal(typeof K.zeroWidthMethods, 'function');
  const zw = K.zeroWidthMethods(fit([0.5, 0.5, 0.5], [0.1, 0.1, 0.1]), ORDER);
  assert.ok(zw.includes('SJ'), JSON.stringify(zw));
  assert.ok(!zw.includes('HTS'), 'Higgins-Thompson-Spiegelhalter has a positive width here');
});

test('no method is named when the estimates differ, and missing or NaN limits are not zero width', () => {
  assert.deepEqual(K.zeroWidthMethods(fit([0.1, 0.5, 0.9, 0.3], [0.1, 0.2, 0.15, 0.1]), ORDER), []);
  assert.deepEqual(K.zeroWidthMethods({ A: { lci: NaN, uci: NaN, lpi: NaN, upi: NaN }, B: { lci: 1, uci: 2 }, C: null }, ['A', 'B', 'C']), []);
  assert.deepEqual(K.zeroWidthMethods({ A: { lci: 1, uci: 1 } }, ['A']), ['A']);
});

// With unequal SEs, or an estimate such as 1.1, the weighted mean of identical estimates is off by one rounding
// step, so the Sidik-Jonkman limits differ by about 1e-16 and still print as "1.100 to 1.100".
test('identical estimates that leave only a rounding-sized width are still named', () => {
  for (const [y, se] of [[0.1, [0.1, 0.1, 0.1]], [0.3, [0.1, 0.2, 0.3]], [1.1, [0.1, 0.1, 0.1]], [-0.2, [0.1, 0.2, 0.3]], [100.1, [0.1, 0.2, 0.3]]]) {
    const res = fit(se.map(() => y), se);
    assert.ok(res.SJ.uci - res.SJ.lci > 0, `the case ${y} must exercise a non-zero rounding width`);
    assert.ok(K.zeroWidthMethods(res, ORDER).includes('SJ'), `${y} / ${se}: ${res.SJ.lci} ${res.SJ.uci}`);
  }
  // a narrow but real interval is not named
  assert.deepEqual(K.zeroWidthMethods({ A: { lci: 1, uci: 1.000001 }, B: { lci: -1e-12, uci: 1e-12 } }, ['A', 'B']), []);
});

test('the page prints the note under the methods table', () => {
  assert.match(page, /K\.zeroWidthMethods\(c\.res, ORDER\)/); assert.match(page, /id="zero-width-note"/);
});
