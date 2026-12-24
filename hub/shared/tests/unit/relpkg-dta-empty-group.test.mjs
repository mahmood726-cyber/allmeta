// Related-package register, lane dta: neighbour found while probing zero cells (not a register row). TEST ONLY, red on
// main: the right behaviour is a judgement call (decision needed).
//
// A study with no diseased participants (TP = 0 and FN = 0) has no information on sensitivity. mada's checkdata()
// stops only at three or more zero cells, so reitsma() adds 0.5 to the cells and pools a "sensitivity" of
// 0.5/1 = 0.5 with variance 1/0.5 + 1/0.5 = 4 on the logit scale. shared/dta-bivariate.js does the same (as do
// dta-sroc, hsroc and the HTA module, which use it), without a word. The same holds for a study with no
// non-diseased participants (FP = 0 and TN = 0) and specificity.
// Expected here: the engine either refuses such a study or reports it (fit.emptyGroupStudies), so a page can say so.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const B = require('../../../../shared/dta-bivariate.js');
const BASE = [[80, 40, 20, 160], [95, 5, 5, 95], [60, 30, 40, 170], [88, 12, 12, 88], [70, 50, 30, 150], [92, 8, 8, 192]].map((a) => ({ tp: a[0], fp: a[1], fn: a[2], tn: a[3] }));

for (const [what, extra] of [['no diseased participants', { tp: 0, fp: 3, fn: 0, tn: 20 }], ['no non-diseased participants', { tp: 12, fp: 0, fn: 3, tn: 0 }]]) {
  test(`a study with ${what} is refused or reported, not pooled silently as 0.5`, () => {
    const without = B.fit(BASE);
    let f = null, refused = null;
    try { f = B.fit([extra, ...BASE]); } catch (e) { refused = e.message; }
    if (refused !== null) { assert.match(refused, /no (non-)?diseased|empty group/i); return; }
    // the fault, in numbers: the made-up 0.5 moves the pooled value
    const moved = Math.abs(f.sens - without.sens) + Math.abs(f.spec - without.spec);
    assert.ok(Array.isArray(f.emptyGroupStudies) && f.emptyGroupStudies.length === 1,
      `fit has no report of the empty group; pooled sensitivity ${without.sens.toFixed(4)} -> ${f.sens.toFixed(4)}, specificity ${without.spec.toFixed(4)} -> ${f.spec.toFixed(4)} (moved by ${moved.toFixed(4)})`);
  });
}
