// shared/stats-qt.js at large df and in the far tails, against R 4.x (pchisq, qt; values printed with %.17g).
// Before the repair: pchisq stopped its series / continued fraction at a 3e-7 step or 200 terms (0.3% off at df 30,000,
// 1e-6 off at df 1,000); 1 - pchisq() was the only way to an upper tail (0 beyond chi-square 75 on 1 df); and qt solved
// on the upper side, pt(t) = 1 - p, so it lost every digit of p below about 1e-10 and stopped at |t| = 1e15.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const S = require(fileURLToPath(new URL('../../../../shared/stats-qt.js', import.meta.url)));
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);

const CHI = [ // x, df, lower, upper
  [29706.7, 30297.3, 0.0079258470805850488, 0.99207415291941503],
  [8254, 8403, 0.12485191610118729, 0.87514808389881271],
  [918.709, 1026.59, 0.0070458556813902664, 0.99295414431860973],
  [789.813, 793, 0.47472930967197829, 0.52527069032802165],
  [150, 200, 0.0033524414981869919, 0.99664755850181297],
  [3.84, 1, 0.94995647875129474, 0.050043521248705224],
  [60, 1, 0.99999999999999056, 9.4857375710738494e-15],
  [100, 1, 1, 1.5239706048321054e-23],
  [700, 1, 1, 2.9902269751246203e-154],
  [2500, 2000, 0.99999999999989264, 1.0740080231386176e-13],
];
test('pchisq matches R to 1e-9 relative from df 1 to 30,000', () => {
  for (const [x, df, lo] of CHI) assert.ok(rel(S.pchisq(x, df), lo) < 1e-9, `pchisq(${x}, ${df}) = ${S.pchisq(x, df)}, R ${lo}`);
});
test('pchisqUpper gives the upper tail without 1 - p cancellation', () => {
  assert.equal(typeof S.pchisqUpper, 'function');
  for (const [x, df, , up] of CHI) assert.ok(rel(S.pchisqUpper(x, df), up) < 1e-9, `pchisqUpper(${x}, ${df}) = ${S.pchisqUpper(x, df)}, R ${up}`);
  assert.equal(S.pchisqUpper(0, 3), 1);
  assert.equal(S.pchisqUpper(-1, 3), 1)   // as R: pchisq(-1, 3, lower.tail = FALSE) is 1;
});
const QT = [
  [1e-10, 1, -3183098861.8379064], [1e-10, 2.5, -8765.4377713645972], [1e-10, 30, -9.377489780407144],
  [1e-15, 1.5, -5219469427.344636], [1e-15, 4, -7400.8278197228174], [1e-20, 3, -4795275.7204689756],
  [1e-50, 7.3, -14626612.876690645], [1e-100, 10, -25645257189.482021], [1e-300, 25, -4517248009978.376],
  [1e-12, 0.5, -1.0284911563163568e+23], [0.025, 0.5, -164.55767348049446], [0.025, 28, -2.048407141795245],
  [5e-04, 3, -12.923978636687483],
];
test('qt keeps the digits of a small lower-tail p (R qt to 1e-9 relative)', () => {
  for (const [p, df, q] of QT) assert.ok(rel(S.qt(p, df), q) < 1e-9, `qt(${p}, ${df}) = ${S.qt(p, df)}, R ${q}`);
});
test('qt is antisymmetric where 1 - p is exact, and unchanged at the usual levels', () => {
  assert.ok(rel(S.qt(0.975, 28), 2.048407141795245) < 1e-12);
  assert.ok(rel(S.qt(0.9995, 3), 12.923978636687483) < 1e-10);
  assert.equal(S.qt(0.5, 7), 0);
  assert.equal(S.qt(0.75, 4), -S.qt(0.25, 4));
});
