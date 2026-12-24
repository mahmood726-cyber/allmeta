// hub/shared/csv-upload.js: an unrelated short header must not be read as the standard-error
// column. TEST ONLY - expected to FAIL; the near-miss rule is a documented design choice, so
// changing it needs a decision (see LANE_C.md). metaSEM 2.0 register class M9 (a column taken
// for another because of its name).
// Run: node --test hub/shared/tests/unit/rbug-msem-c-csv-fuzzy-short-header.test.mjs
//
// The parser maps any header within two edits of a declared column name. "SE" has two
// letters, so EVERY one- or two-letter header that is not a known quantity is within two
// edits of it. With the multilevel-ma column list (study, effect, SE, label) and a file that
// has no SE column, the headers a, b, x, id, ID, es, yr, age, x1, no, sex, dose and se2 are
// each read as SE; the file is analysed with that column as the standard error and the only
// trace is one warning line. (sd and p are refused, n, k, df, z, w are kept as extra columns:
// those cases were already handled.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../../csv-upload.js', import.meta.url), 'utf8');
const window = {}; const ctx = vm.createContext({ window, document: {}, console, Blob: function () {}, URL: {} });
vm.runInContext(src, ctx);
const parse = window.alm.csvUpload.parse;
// The column list multilevel-ma/index.html passes to the upload control.
const columns = [{ name: 'study', required: true, type: 'string' }, { name: 'effect', required: true, type: 'float' }, { name: 'SE', required: true, type: 'float' }, { name: 'label', required: false, type: 'string' }];

test('an exact SE header is read as SE (control)', () => {
  const o = parse('study,effect,SE\nA,0.3,0.1\nB,0.2,0.2', columns);
  assert.equal(o.rows.length, 2); assert.equal(Number(o.rows[0].SE), 0.1);
});

for (const h of ['a', 'b', 'x', 'id', 'age', 'sex', 'dose', 'yr', 'no']) {
  test(`header "${h}" in a file without an SE column is not analysed as the standard error`, () => {
    // Column h holds 7 and 5: ages, ids or doses, not standard errors.
    const o = parse(`study,effect,${h}\nA,0.3,7\nB,0.2,5`, columns);
    const usedAsSE = o.rows.length > 0 && o.rows[0].SE != null && Number(o.rows[0].SE) === 7;
    assert.equal(usedAsSE, false, `rows loaded with SE = column "${h}"; warnings: ${o.warnings.join(' | ')}`);
  });
}

// d, g, smd and md are accepted on purpose as names of the effect column (decision 24 Dec):
// before the near-miss rule was tightened they reached it only by accident of edit distance.
for (const h of ['d', 'g', 'smd', 'md', 'SMD']) {
  test(`header "${h}" is read as the effect column, never as SE`, () => {
    const o = parse(`study,${h},SE\nA,0.3,0.1\nB,0.2,0.2`, columns);
    assert.equal(o.rows.length, 2, o.warnings.join(' | '));
    assert.equal(Number(o.rows[0].effect), 0.3); assert.equal(Number(o.rows[0].SE), 0.1);
    const o2 = parse(`study,effect,${h}\nA,0.3,7\nB,0.2,5`, columns);
    assert.equal(o2.rows.length > 0 && Number(o2.rows[0].SE) === 7, false);
  });
}
