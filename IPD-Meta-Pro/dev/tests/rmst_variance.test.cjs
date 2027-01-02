// The restricted-mean variance in the RMST meta-analysis, in the page and in its source modules.
// Reference: the survfit formula for rmean and se(rmean) written out in base R (tau 15.54), on the data below.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');

const data = fs.readFileSync(path.join(__dirname, 'rmst_variance_data.csv'), 'utf8').trim().split(/\r?\n/).slice(1)
  .map((l) => { const [study, trt, time, event] = l.split(','); return { study, trt: +trt, time: +time, event: +event }; });
const R = { 's1 0': [9.5828571429, 1.4319632297], 's1 1': [8.8614285714, 1.5938458998], 's2 0': [9.5680408163, 1.1393979390],
  's2 1': [11.5460317460, 1.3277636733], 's3 0': [6.7671428571, 1.1992184651], 's3 1': [8.8180952381, 1.5570546932] };

const fn = (src, name) => { const m = src.match(new RegExp('function ' + name + '\\([\\s\\S]*?\\n}\\n')); assert.ok(m, name); return m[0]; };
const page = read('ipd-meta-pro.html');

for (const [label, records] of [['page', page], ['module', read('dev/modules/02_01_math-utils.js')]]) {
  test('restricted mean and its SE equal R: ' + label, () => {
    // the module now equals the page (dev/tests/modules_match_shipped.test.cjs), so it needs the same helper the page uses
    const usable = fn(page, 'ipdTimeIsUsable');
    const rmst = new Function(usable + fn(page, 'calculateKaplanMeier') + fn(records, 'computeRMSTFromRecords') + 'return computeRMSTFromRecords;')();
    for (const [key, [mean, se]] of Object.entries(R)) {
      const [study, trt] = key.split(' ');
      const got = rmst(data.filter((d) => d.study === study && d.trt === +trt), 15.54, 'time', 'event');
      assert.ok(Math.abs(got.rmst - mean) < 1e-8, `${key} rmst ${got.rmst} vs ${mean}`);
      assert.ok(Math.abs(got.se - se) < 1e-8, `${key} se ${got.se} vs ${se}`);
    }
  });
}

test('no copy of the group estimate uses rmst squared times the cumulative hazard', () => {
  for (const src of [page, read('dev/modules/02_22_beyond-r40.js')]) {
    assert.doesNotMatch(src, /const variance = Math\.max\(1e-10, rmst \* rmst \* cumHazard\)/);
  }
});
