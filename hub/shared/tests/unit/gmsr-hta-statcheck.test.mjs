// HTA "StatCheck (p-values)" screen (HTA/src/engine/frontierMeta.js, DataFabricationDetection.statcheck) against the
// fault classes found in R statcheck 1.6.1 (audit register rows S1-S8, 24 Dec 2026).
// The HTA check takes numbers (t, df, p / F, df1, df2, p), not text, so the text-parsing faults do not apply. Two
// relatives did: a study with nothing to test was reported "OK", and t = 0 or p = 0 were skipped as missing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const F = require(path.join(here, '../../../../HTA/src/engine/frontierMeta.js'));
const det = new F.DataFabricationDetection();
const one = (s) => det.statcheck([s]).results[0];

test('a study with no t, F or p is NOT_CHECKED, never OK (the page passes mean/SD rows to this check)', () => {
  const r = det.statcheck([{ id: 'a', n: 47, mean: 3.52, sd: 1.23, t: NaN, df: NaN, p: NaN, F: NaN, df1: NaN, df2: NaN }, { id: 'b', t: 2.2, df: 28, p: 0.036 }]);
  assert.equal(r.results[0].flag, 'NOT_CHECKED'); assert.equal(r.results[0].allConsistent, null);
  assert.equal(r.results[1].flag, 'OK');
  assert.deepEqual([r.summary.total, r.summary.checked, r.summary.notChecked, r.summary.consistent, r.summary.inconsistent], [2, 1, 1, 1, 0]);
  const none = det.statcheck([{ id: 'a', n: 10, mean: 3, sd: 1 }]);
  assert.equal(none.summary.checked, 0); assert.equal(none.summary.inconsistentRate, null);
});

test('statcheck row S4: t = 0 with p = 1 is tested and consistent; t = 0 with p = .04 is tested and inconsistent', () => {
  const a = one({ id: 'z', t: 0, df: 30, p: 1 });
  assert.equal(a.checks.length, 1); assert.equal(a.checks[0].expected, 1); assert.equal(a.flag, 'OK');
  assert.equal(one({ id: 'z', t: 0, df: 30, p: 0.04 }).flag, 'INCONSISTENT');
  const f = one({ id: 'f', F: 0, df1: 1, df2: 30, p: 1 }); assert.equal(f.flag, 'OK');
});

test('a reported p of 0 is tested (it was skipped): consistent only when the true p is below the 0.01 tolerance', () => {
  assert.equal(one({ id: 'p0', t: 9, df: 30, p: 0 }).flag, 'OK');
  assert.equal(one({ id: 'p0', t: 1.0, df: 30, p: 0 }).flag, 'INCONSISTENT');
});

test('statcheck row S2: a very small p given as a number is not flagged (t(100) = 4.50, p = 1.8e-5)', () => {
  const r = one({ id: 's', t: 4.5, df: 100, p: 1.8e-5 });
  assert.equal(r.flag, 'OK'); assert.ok(Math.abs(r.checks[0].expected - 1.838e-5) < 2e-8, String(r.checks[0].expected));
});

test('statcheck row S7 and sign handling: the sign of t does not matter, a positive F stays positive', () => {
  assert.equal(one({ id: 'n', t: -2.2, df: 28, p: 0.036 }).checks[0].expected, one({ id: 'p', t: 2.2, df: 28, p: 0.036 }).checks[0].expected);
  const f = one({ id: 'f', F: 4.5, df1: 1, df2: 20, p: 0.047 }); assert.equal(f.flag, 'OK'); assert.ok(Math.abs(f.checks[0].expected - 0.04658) < 5e-5);
  assert.equal(one({ id: 'neg', F: -4.5, df1: 1, df2: 20, p: 0.047 }).flag, 'NOT_CHECKED');
});

test('statcheck row S3: one unusable study does not stop the run or change the others', () => {
  const r = det.statcheck([{ id: 'a', t: 2.2, df: 28, p: 0.036 }, { id: 'r', r: 1, df: 20, p: 0.001 }, { id: 'bad', t: Infinity, df: 0, p: 0.5 }, { id: 'c', F: 4.5, df1: 1, df2: 30, p: 0.042 }]);
  assert.deepEqual(r.results.map((x) => x.flag), ['OK', 'NOT_CHECKED', 'NOT_CHECKED', 'OK']);
});

test('numbers given as text are not tested (they used to give a nonsense p from string arithmetic)', () => {
  assert.equal(one({ id: 's', t: '2.20', df: '28', p: '.036' }).flag, 'NOT_CHECKED');
});

test('the page does not count NOT_CHECKED as a flag and says how many studies StatCheck tested', () => {
  const ui = readFileSync(path.join(here, '../../../../HTA/src/ui/advancedUI.js'), 'utf8');
  assert.equal(ui.split("flag !== 'NOT_CHECKED'").length - 1, 2);
  assert.match(ui, /StatCheck tested \$\{statcheck\.summary\.checked\} of \$\{statcheck\.summary\.total\} studies/);
});
