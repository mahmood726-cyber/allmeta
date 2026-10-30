// Regression (P12 D6): Q.small = Q - Q.resid is >= 0 in exact arithmetic. At a perfect
// radial fit both terms are rounding noise and the subtraction can go slightly negative,
// which made plus.js chisqSF throw 'invalid-chi-square' and refuse the comparison panel.
// Runs the actual inline page engine and the unchanged plus.js (no formula mirror).
const assert = require('node:assert/strict');
const path = require('node:path');
const {load} = require('../validate/loo/replay.cjs');
const page = process.env.LIMIT_MA_PAGE || path.join(__dirname, '..', 'index.html');
const {window: w, nodes} = load({page});
const {chisqSF} = require(path.join(path.dirname(page), 'plus.js'));
// Synthetic constant-effect input (P12 synthetic gate_pass): perfect radial fit.
const te = -0.38566248081198462;
const se = [0.33632833611730922, 0.40023071997959797, 0.46413310384188672,
  0.52803548770417552, 0.59193787156646427, 0.65584025542875302];
const text = Array.from({length: 18}, (_, i) => `${te},${se[i % 6]}`).join('\n');
w.__almLimitValidationRun(text, true);
const r = w._almLastLimit();
assert.ok(r, 'fit refused: ' + (nodes['limit-error'] && nodes['limit-error'].textContent));
assert.ok(Number.isFinite(r.Q_small), 'Q_small not finite');
assert.ok(r.Q_small >= 0, `Q_small is negative (${r.Q_small}); chisqSF would refuse`);
assert.equal(chisqSF(r.Q_small, 1), 1);
// A materially negative statistic must still be refused by the unchanged chisqSF.
assert.throws(() => chisqSF(-1e-6, 1), /invalid-chi-square/);
assert.throws(() => chisqSF(-8.874685183736381e-31, 1), /invalid-chi-square/);
console.log('qsmall-cancellation: 5/5 checks passed (Q_small=' + r.Q_small + ')');
