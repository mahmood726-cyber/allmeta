// Input sweep r7: HTA beginner-mode paste/analyse read the grid by position, dropped bad rows silently and put pasted text into HTML attributes unescaped.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
globalThis.document = { addEventListener() {} };
globalThis.window = globalThis;
globalThis.localStorage = { getItem() { return null; } };
const { BeginnerMode: B } = createRequire(import.meta.url)(resolve(fileURLToPath(new URL('../../../../HTA/src/ui/', import.meta.url)), 'beginnerMode.js'));
test('a heading with the SE before the effect, or a variance or SD under the SE position, is refused', () => {
  assert.ok(B.parsePaste('Study\tSE\tEffect\tYear\nA\t0.1\t0.5\t2020').problems.length >= 1);
  assert.ok(B.parsePaste('Study\tEffect\tVariance\nA\t0.5\t0.01\nB\t0.4\t0.02').problems.some(p => /variance/.test(p)));
  assert.ok(B.parsePaste('Study\tEffect\tSD\nA\t0.5\t0.3').problems.some(p => /standard deviation/.test(p)));
  const ok = B.parsePaste('Study\tEffect\tSE\tYear\nA\t0.5\t0.1\t2020\nB\t0.4\t0.2\t2021');
  assert.deepEqual(ok.problems, []); assert.equal(ok.rows.length, 2); assert.equal(ok.skippedHeader, true);
});
test('a decimal comma, a percent or a range cell is named, not blanked', () => {
  const p = B.parsePaste('A\t0,5\t0.1\nB\t0.4\t12%\nC\t0.3\t0.1-0.2').problems.join(' | ');
  assert.match(p, /Row 1: the effect "0,5"/); assert.match(p, /Row 2: the standard error "12%"/); assert.match(p, /Row 3: the standard error "0\.1-0\.2"/);
});
test('rows that cannot be analysed are named and returned as dropped, never silently lost', () => {
  const r = B.collectStudies([{ study: 'A', effect: '0.5', se: '0.1', year: '2020' }, { study: 'B', effect: '', se: '0.1', year: '' }, { study: 'C', effect: '0.2', se: '0', year: '' }, { study: '', effect: '1', se: '1', year: '' }]);
  assert.equal(r.studies.length, 1); assert.equal(r.dropped.length, 3);
  assert.match(r.dropped[0], /Row 2 \(B\)/); assert.match(r.dropped[1], /Row 3 \(C\).*above 0/); assert.match(r.dropped[2], /no study name/);
});
test('pasted text cannot break out of an HTML attribute', () => {
  const e = B.escapeAttr('x" onfocus="alert(1)"><img src=x onerror=alert(1)>');
  assert.ok(!/["<>]/.test(e)); assert.match(e, /&quot;/);
});
test('blank grid rows are ignored, not reported as dropped', () => {
  const r = B.collectStudies([{ study: 'A', effect: '0.5', se: '0.1', year: '' }, { study: '', effect: '', se: '', year: '' }, { study: 'B', effect: '0.4', se: '0.2', year: '' }, { study: '', effect: '', se: '', year: '' }]);
  assert.equal(r.studies.length, 2); assert.equal(r.dropped.length, 0);
});
test('a first row that holds numbers or NA is a data row to be named, not a heading', () => {
  for (const t of ['A\t0,25\t0,1', 'A\tNA\tNA\nB\t0.2\t0.1']) {
    const r = B.parsePaste(t);
    assert.equal(r.skippedHeader, false); assert.match(r.problems[0], /^Row 1: the effect/);
  }
  assert.equal(B.parsePaste('Study\tlogOR\tSE\nA\t0.1\t0.3').skippedHeader, true);
});
