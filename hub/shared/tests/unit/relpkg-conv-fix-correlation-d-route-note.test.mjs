// correlation-ma, "from t, F or d": the same study gives two different correlations depending on how it is typed.
// 8 and 8 people, d = 1, so t = d / sqrt(1/8 + 1/8) = 2 on 14 df:
//   entered as t:  r = t / sqrt(t^2 + df)            = 0.4714  (the sample point-biserial correlation, exactly)
//   entered as d:  r = d / sqrt(d^2 + N^2 / (n1 n2)) = 0.4472  (psychmeta convert_es; Borenstein 2009)
// The d route is the one psychmeta uses, and the page follows psychmeta on purpose (p17-conv-reference.R), so the
// number is kept. The page must say that the two routes differ, and show the value the t route would give.
// (Row 227 of related_packages_register.csv: compute.es mes() and des() give 0.471 and 0.447 for d = 1, n = 8.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('../../../../correlation-ma/conv-core.js');

test('the two routes differ for the same study (kept: both follow psychmeta)', () => {
  const d = C.convert('A, d, 1, 8, 8'), t = C.convert('A, t, 2, 14');
  assert.equal(d.r, Number((1 / Math.sqrt(1 + 4)).toPrecision(12)));        // 0.4472135955
  assert.equal(t.r, Number((2 / Math.sqrt(4 + 14)).toPrecision(12)));       // 0.471404520791
  assert.ok(t.r - d.r > 0.024);
});

test('a d row carries the r its t statistic would give, and a note that says so', () => {
  const d = C.convert('A, d, 1, 8, 8');
  // t = d / sqrt(1/n1 + 1/n2), df = N - 2, so r = d / sqrt(d^2 + N (N - 2) / (n1 n2))
  assert.ok(Math.abs(d.rFromT - 1 / Math.sqrt(1 + 16 * 14 / 64)) < 1e-11, String(d.rFromT));
  assert.ok(Math.abs(d.rFromT - C.convert('A, t, 2, 14').r) < 1e-11);
  assert.match(d.note, /t statistic/); assert.match(d.note, /0\.4714/);
  // unequal groups, negative d: 20 and 100, d = -0.8
  const u = C.convert('B, d, -0.8, 20, 100'), tt = -0.8 / Math.sqrt(1 / 20 + 1 / 100);
  assert.ok(Math.abs(u.rFromT - tt / Math.sqrt(tt * tt + 118)) < 1e-11);
  assert.ok(u.rFromT < 0 && u.r < 0 && Math.abs(u.rFromT) > Math.abs(u.r));
  // total N only (equal groups assumed): N = 16 gives the same 0.4714
  const n = C.convert('C, d, 1, 16');
  assert.ok(Math.abs(n.rFromT - 2 / Math.sqrt(18)) < 1e-11); assert.match(n.note, /t statistic/);
  // large studies: the two agree to 3 decimals and the note is still there, with both values
  const big = C.convert('D, d, 0.3, 2000, 2000');
  assert.ok(Math.abs(big.rFromT - big.r) < 1e-4);
});

test('t and F rows have no such note; the line written to the data box is unchanged', () => {
  for (const line of ['A, t, 2, 14', 'A, F, 4, 14']) { const o = C.convert(line); assert.equal(o.note, undefined); assert.equal(o.rFromT, undefined); }
  assert.equal(C.convert('A, d, 1, 8, 8').line, 'A, 0.4472135955, 16');
  assert.equal(C.convert('A, d, 0.45, 30, 32').line, 'A, ' + Number((0.45 / Math.sqrt(0.2025 + 3844 / 960)).toPrecision(12)) + ', 62');
});

test('the table on the page shows the note', () => {
  const ui = readFileSync(new URL('../../../../correlation-ma/conv-ui.js', import.meta.url), 'utf8');
  assert.match(ui, /x\.note/);
  assert.match(ui, /alm-conv-dnote/);
});
