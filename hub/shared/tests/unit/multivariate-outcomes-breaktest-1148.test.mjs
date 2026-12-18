// multivariate-outcomes: faults found by break-testing PR #1148 with new inputs.
//  1. The p-value of a pooled effect was 2 * (1 - Phi(|z|)), which cancels to 0 (or to 1.1e-16 steps) once |z| > ~8.3:
//     the page printed "0.0000" where R's 2 * pnorm(-|z|) is 8e-21. It is now the upper tail itself.
//  2. Rows written with decimal commas ("0,3, 0,01, ...") were read as twice the outcomes (effect 0, variance 3, ...)
//     and fitted without a word in the unknown-correlation modes. A value such as "01" is now refused by row, and data
//     with no decimal point at all carry a note.
//  3. Two outcomes with the same name were accepted; the exported R script then fails (duplicated factor levels).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const shared = path.join(here, '..', '..', '..', '..', 'shared');
const E = require(path.join(shared, 'multivariate-outcomes.js'));
const V = require(path.join(shared, 'vibration-of-effects.js'));   // logPNorm2: an independent log-space normal tail

const STRONG = [
  'a, 1.31, 0.021, 0.20, 0.020, 0.1', 'b, 1.25, 0.018, 0.10, 0.020, 0.1', 'c, 1.36, 0.025, 0.30, 0.020, 0.1',
  'd, 1.29, 0.015, 0.25, 0.020, 0.1', 'e, 1.33, 0.019, 0.15, 0.022, 0.1', 'f, 1.27, 0.022, 0.22, 0.019, 0.1',
].join('\n');

test('p-value of a pooled effect is the normal upper tail, not 1 - Phi: |z| > 8.3 no longer prints 0', () => {
  const pr = E.parseText(STRONG), fit = E.fit(E.buildData(pr.outcomes, pr.rows), { method: 'REML' });
  assert.equal(fit.ok, true);
  const o = fit.outcomes[0];
  assert.ok(Math.abs(o.z) > 15, `z = ${o.z}`);
  const ref = Math.exp(V.logPNorm2(o.z));               // 2 * pnorm(-|z|)
  assert.ok(ref > 0 && ref < 1e-50);
  assert.ok(o.pval > 0, `p = ${o.pval} for z = ${o.z}; R gives ${ref}`);
  assert.ok(Math.abs(o.pval / ref - 1) < 1e-6, `p = ${o.pval}, R gives ${ref}`);
  // ordinary z: unchanged to the accuracy of the approximation
  const o2 = fit.outcomes[1], ref2 = Math.exp(V.logPNorm2(o2.z));
  assert.ok(Math.abs(o2.pval / ref2 - 1) < 1e-6, `p = ${o2.pval}, R gives ${ref2}`);
});

test('2 * pnorm(-|z|) against R constants', () => {
  // R 4.5.1: sprintf("%.15e", 2 * pnorm(-c(1.959963984540054, 5, 9.36, 20)))
  const R = [[1.959963984540054, 5.0e-2], [5, 5.733031437583878e-7], [9.36, 7.973669222631960e-21], [20, 5.507248237212467e-89]];
  for (const [z, p] of R) {
    assert.ok(Math.abs(E._pNorm2(z) / p - 1) < 1e-6, `z = ${z}: ${E._pNorm2(z)} vs R ${p}`);
    assert.equal(E._pNorm2(-z), E._pNorm2(z));
  }
  assert.equal(E._pNorm2(0), 1);
});

test('decimal commas: a value like "01" is refused by row, never read as twice the outcomes', () => {
  const txt = 'a, 0,3, 0,01, 0,2, 0,02\nb, 0,1, 0,02, 0,1, 0,02\nc, 0,5, 0,02, 0,3, 0,02';
  const pr = E.parseText(txt);
  assert.ok(pr.error, 'decimal-comma rows must be refused, got ' + JSON.stringify(pr).slice(0, 200));
  assert.match(pr.error, /Row 1/);
  assert.match(pr.error, /decimal/i);
  // with an outcomes line too
  assert.match(E.parseText('outcomes: A, B, C, D\n' + txt).error, /decimal/i);
  // ordinary numbers are untouched
  for (const ok of ['0', '-0', '0.01', '-0.5', '+0.25', '1e-3', '10', '.5', '100']) {
    const r = E.parseText(`a, ${ok}, 0.01, 0.2, 0.02\nb, 0.1, 0.02, 0.1, 0.02`);
    assert.equal(r.error, undefined, `${ok}: ${r.error}`);
  }
});

test('data with no decimal point anywhere carry a decimal-comma note; ordinary data do not', () => {
  const pr = E.parseText('a, 0,3, 0,5, 1,2, 0,4\nb, 0,1, 0,2, 1,1, 0,2\nc, 0,5, 0,2, 1,3, 0,2');
  assert.equal(pr.error, undefined);
  assert.equal(pr.warnings.filter((w) => /decimal/i.test(w)).length, 1, JSON.stringify(pr.warnings));
  const ok = E.parseText(STRONG);
  assert.deepEqual(ok.warnings, []);
  // an ambiguous width (14 values) keeps its own warning and gets the note once
  const amb = E.parseText(['a', 'b', 'c'].map((l) => l + ', 1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2').join('\n'));
  assert.equal(amb.warnings.filter((w) => /decimal/i.test(w)).length, 1, JSON.stringify(amb.warnings));
});

test('outcome names must be distinct (the R script uses them as factor levels)', () => {
  const pr = E.parseText('outcomes: A, B, A\n' + ['s1', 's2', 's3'].map((l) => l + ', 0.1, 0.04, 0.2, 0.05, 0.3, 0.05').join('\n'));
  assert.ok(pr.error);
  assert.match(pr.error, /"A"/);
  assert.match(pr.error, /more than once|distinct|twice/i);
  assert.equal(E.parseText('outcomes: A, B, a\n' + ['s1', 's2', 's3'].map((l) => l + ', 0.1, 0.04, 0.2, 0.05, 0.3, 0.05').join('\n')).error, undefined);
});
