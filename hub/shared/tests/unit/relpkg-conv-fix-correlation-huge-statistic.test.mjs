// correlation-ma, "from t, F or d": a very large statistic became r = 0.
// r = t / sqrt(t^2 + df) was computed with t * t, which overflows to infinity above about 1.3e154, so the page
// wrote "label, 0, n" into the data box: the strongest possible result entered as no correlation at all.
// The same happened for d and F. (Neighbour of rows 93 and 224 of related_packages_register.csv, sign and size lost in
// t-to-r; the effect-size-converter case is PR #1590.) A statistic so large that r is 1 to the 12 digits the page
// keeps cannot be pooled (Fisher's z is infinite), so the line is refused with the reason.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('../../../../correlation-ma/conv-core.js');

test('a huge t, d or F never becomes r = 0', () => {
  for (const line of ['A, t, 1e200, 20', 'A, t, -1e200, 20', 'A, d, 1e200, 30, 32', 'A, d, -1e200, 62', 'A, F, 1e308, 20', 'A, t, 1e155, 4']) {
    const o = C.convert(line);
    assert.ok(o.error, line + ' is refused');
    assert.match(o.error, /too large|r would be/i);
    assert.equal(o.r, undefined); assert.equal(o.line, undefined);
  }
});

test('large but usable statistics keep the exact value and the sign', () => {
  // t = -2e154 on 1e308 df: t^2 = 4e308 is above the largest double, but r = -1 / sqrt(1 + df / t^2) = -1 / sqrt(1.25)
  const big = C.convert('A, t, -2e154, 1e308');
  assert.ok(!big.error, big.error);
  assert.ok(Math.abs(big.r + 1 / Math.sqrt(1.25)) < 1e-11, String(big.r));
  // t = 50 on 10 df: r = 50 / sqrt(2510) = 0.998006
  const t50 = C.convert('A, t, 50, 10');
  assert.ok(Math.abs(t50.r - 50 / Math.sqrt(2510)) < 1e-11);
  // d = 40 with 30 and 32: r = 40 / sqrt(1600 + 62^2 / 960)
  const d40 = C.convert('A, d, -40, 30, 32');
  assert.ok(Math.abs(d40.r + 40 / Math.sqrt(1600 + 3844 / 960)) < 1e-11);
});

test('ordinary lines are unchanged to the last digit', () => {
  const want = [['A, t, 2.31, 48', 2.31 / Math.sqrt(2.31 * 2.31 + 48), 50], ['A, t, -3, 18', -3 / Math.sqrt(27), 20],
    ['A, F, 5.3, 48', Math.sqrt(5.3 / 53.3), 50], ['A, F, -6.25, 38', -Math.sqrt(6.25 / 44.25), 40],
    ['A, d, 0.45, 30, 32', 0.45 / Math.sqrt(0.2025 + 3844 / 960), 62], ['A, d, -0.5, 100', -0.5 / Math.sqrt(4.25), 100], ['A, t, 0, 30', 0, 32]];
  for (const [line, r, n] of want) {
    const o = C.convert(line);
    assert.equal(o.r, Number(r.toPrecision(12)), line); assert.equal(o.n, n);
  }
});

// ---- second review (reviewer B): the F branch did not get the same care as t. When F + df2 overflows, r was set
// to 1 and the line refused ("r would be 1 to 12 digits"), although r = sqrt(F / (F + df2)) = 1 / sqrt(1 + df2 / F)
// is an ordinary number: F = df2 = 1e308 gives r = 1 / sqrt(2) = 0.707106781187.
test('F with F + df2 beyond the largest number: r = 1 / sqrt(1 + df2 / F), not a refusal', () => {
  let r = C.convert('A, F, 1e308, 1e308');
  assert.equal(r.error, undefined, r.error); assert.equal(r.r, Number((1 / Math.sqrt(2)).toPrecision(12))); assert.equal(r.r, 0.707106781187);
  r = C.convert('A, F, -1e308, 1e308'); assert.equal(r.r, -0.707106781187);
  r = C.convert('A, F, 4e307, 1.6e308');                       // F / (F + df2) = 0.2
  assert.equal(r.error, undefined, r.error); assert.equal(r.r, Number(Math.sqrt(0.2).toPrecision(12)));
  // still refused when r really is 1 to 12 digits
  assert.match(C.convert('A, F, 1e308, 20').error, /too large: r would be 1 to 12 digits/);
  // ordinary F lines are untouched: F(1, 48) = 5.3
  assert.equal(C.convert('A, F, 5.3, 48').r, Number(Math.sqrt(5.3 / 53.3).toPrecision(12)));
});
