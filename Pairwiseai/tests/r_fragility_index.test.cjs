'use strict';
// fragilityIndex called calculateEffectSizes, which exists nowhere in the bundle (the function is convertToEffectSizes),
// so every significant binary analysis threw a ReferenceError that the page's safe wrapper turned into "Fragility Index
// not available". The Fragility Index is now computed; its value is compared with an independent metafor implementation
// on CI (validation/r-misc/fragility_compare.cjs).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
globalThis.__core = require(path.join(__dirname, '..', '..', 'shared', 'ma-core.js'));
const { load } = require('./r4_extract.cjs');
const PRE = `const AlmMaCore=globalThis.__core; const AppState={settings:{dataType:'binary',effectMeasure:'OR',continuityCorrection:'constant'}};
const CONFIG={CONTINUITY_CORRECTION:0.5}; const AlmTail={pnormUpper:(z)=>0.5*erfc(z/Math.SQRT2)};
function erfc(x){const z=Math.abs(x),t=1/(1+0.5*z);const r=t*Math.exp(-z*z-1.26551223+t*(1.00002368+t*(0.37409196+t*(0.09678418+t*(-0.18628806+t*(0.27886807+t*(-1.13520398+t*(1.48851587+t*(-0.82215223+t*0.17087277)))))))));return x>=0?r:2-r;}`;
const m = load(['fragilityIndex', 'sum', 'convertToEffectSizes', 'getContinuityCorrection', 'pairwiseNonZeroOR', 'calculateLogOR', 'calculateLogRR', 'calculateRD',
  'estimateTau2_REML', 'estimateTau2_REML_local', 'estimateTau2_DL', 'pairwiseDLCoefficient', 'resolveGenQWeights', 'calculatePooledEstimate'], ['fragilityIndex'], PRE);
const studies = [{ events_t: 5, n_t: 100, events_c: 20, n_c: 100 }, { events_t: 8, n_t: 120, events_c: 25, n_c: 118 }, { events_t: 3, n_t: 60, events_c: 12, n_c: 62 }];
test('binary significant result: the Fragility Index is available (it threw before the repair)', () => {
  const r = m.fragilityIndex(studies, { p_value: 0.001 });
  assert.equal(r.available, true);
  assert.ok(Number.isInteger(r.fragility_index) && r.fragility_index >= 1);
});
test('non-significant result stays "not applicable"', () => {
  assert.equal(m.fragilityIndex(studies, { p_value: 0.4 }).available, false);
});
