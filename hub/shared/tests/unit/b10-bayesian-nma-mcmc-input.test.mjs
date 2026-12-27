// bayesian-nma MCMC panel: lines that cannot be read as written are refused, never silently read as something else.
// Found by review: with commas between fields a decimal comma shifts the fields ("s1, A, 0,5, 10" was run as 0 of 5),
// and a first data line whose numbers have decimal commas ("s1; A; 1,5; 0,3") was taken for a header and dropped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const P = require('../../../../bayesian-nma/mcmc-panel.js');

test('a decimal comma between comma-separated fields is refused, not read as other numbers', () => {
  const p = P.parse('s1, A, 0,5, 10\ns1, B, 3, 10\ns2, A, 1, 10\ns2, B, 4, 10', 'binom');
  assert.equal(p.errors.length, 1);
  assert.match(p.errors[0], /^Line 1: 5 fields where 4 are expected/);
  assert.match(p.errors[0], /decimal/);
  const n = P.parse('s1, A, 1,5, 0,3\ns1, B, 2.5, 0.3', 'normal');
  assert.match(n.errors[0], /^Line 1: 6 fields where 4 or 5 are expected/);
  const c = P.parse('s1, A, NA, NA\ns1, B, 0,5, 0,2', 'contrast');
  assert.match(c.errors[0], /^Line 2: 6 fields where 4 are expected/);
  const q = P.parse('s1, A, 3, 100,5\ns1, B, 3, 10', 'poisson');
  assert.match(q.errors[0], /^Line 1: 5 fields where 4 are expected/);
});

test('trailing empty fields and the five-field normal layout are still read', () => {
  assert.deepEqual(P.parse('s1, A, 2, 10,\ns1, B, 3, 10, ,', 'binom').errors, []);
  const n = P.parse('s1, A, 1.5, 3, 30\ns1, B, 2.5, 3, 30,', 'normal');
  assert.deepEqual(n.errors, []);
  assert.ok(Math.abs(n.rows[0].stdErr - 3 / Math.sqrt(30)) < 1e-15);
});

test('a first line with decimal commas is a refused data line, not a header', () => {
  const p = P.parse('s1; A; 1,5; 0,3\ns1; B; 2.5; 0.3\ns1; C; 2; 0.3', 'normal');
  assert.equal(p.errors.length, 1);
  assert.match(p.errors[0], /^Line 1: .1,5. is not a plain decimal number .*point for decimals/);   // names the field since the input guards
  const t = P.parse('s1\tA\t1,5\t0,3\ns1\tB\t2.5\t0.3', 'normal');
  assert.match(t.errors[0], /^Line 1: /);
});

test('a header line of words is still skipped', () => {
  for (const h of ['study,treatment,responders,sampleSize', 'Study; Arm; r; n', 'id\ttrt\tevents\ttotal']) {
    const sep = h.indexOf('\t') >= 0 ? '\t' : h.indexOf(';') >= 0 ? ';' : ',';
    const p = P.parse(h + '\n' + ['s1', 'A', '2', '10'].join(sep) + '\n' + ['s1', 'B', '3', '10'].join(sep), 'binom');
    assert.deepEqual(p.errors, []); assert.equal(p.rows.length, 2);
  }
  const c = P.parse('study,treatment,diff,std.err\ns1, A, NA, NA\ns1, B, 0.5, 0.2', 'contrast');
  assert.deepEqual(c.errors, []); assert.equal(c.rows.length, 2);
});
