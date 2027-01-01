// Input sweep r7: multivariate-outcomes infers the outcome count from the row width; a table that is valid at a wrong width is read without a word.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
globalThis.window = globalThis;
createRequire(import.meta.url)(resolve(fileURLToPath(new URL('../../../../shared/', import.meta.url)), 'multivariate-outcomes.js'));
const A = globalThis.AlmMultivariateOutcomes;
const T = 'A, 0.1, 0.01, 0.2, 0.02, 0.3, 0.03\nB, 0.2, 0.02, 0.1, 0.01, 0.4, 0.04\nC, 0.3, 0.03, 0.2, 0.02, 0.1, 0.01';
test('an ordinary table gets no extra notice and the rows are unchanged', () => {
  const r = A.parseText(T);
  assert.equal(r.p, 3); assert.equal(r.rows.length, 3); assert.deepEqual(r.warnings, []);
});
test('a decimal comma (1,5 for 1.5) turns 3 outcomes into a valid 4-outcome table: the stated inference is the only visible sign', () => {
  const r = A.parseText('A, 0.1, 0.01, 0.2, 0.02, 1,5, 0.3, 0.03\nB, 0.2, 0.02, 0.1, 0.01, 2,5, 0.4, 0.04\nC, 0.3, 0.03, 0.2, 0.02, 3,5, 0.1, 0.01');
  assert.ok(!r.error, r.error); assert.equal(r.p, 4);
  assert.ok(r.warnings.some(w => /Row 1: "1" and "5"/.test(w) && /4 outcomes/.test(w) && /decimal comma/.test(w)));
});
test('with an outcomes line the wrong width is refused, not warned about', () => {
  const r = A.parseText('outcomes: a, b, c\n' + T);
  assert.ok(!(r.warnings || []).some(w => /whole numbers/.test(w)));
  assert.ok(A.parseText('outcomes: a, b, c\nA, 0.1, 0.01, 0.2, 0.02, 1,5, 0.3, 0.03').error);
});
