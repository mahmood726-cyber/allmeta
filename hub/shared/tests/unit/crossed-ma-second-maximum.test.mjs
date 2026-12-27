// Two nested terms: the restricted likelihood has two maxima. The search used to stop at the lower one
// (study variance 0, logLik -23.0406). Data: 13 Hedges g on IL-6 after electrical pulse stimulation, CC BY deposit
// (redo of published reviews, record 24462987). Reference: metafor 4.8-0 rma.mv, REML.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const C = createRequire(import.meta.url)('../../../../shared/crossed-ma.js');

const d = {
  study: ["R008","R018","R018","R020","R023","R049","R064","R000","R000","R037","R044","R066","R066"],
  cid: ["R008","R018_Healthy","R018_CFS","R020","R023","R049","R064","R000_C2C12","R000_Human","R037","R044","R066_COL","R066_LM"],
  yi: [1.99771456830058,2.49053311876606,1.85962165642923,4.16527702473106,0.689485401247485,2.59701989056335,4.27815855881582,16.0409955796173,1.06506931486662,1.07131218571151,1.52956780282891,0.217361467206998,1.27963610642479],
  vi: [0.749428968525022,0.710137760783529,0.286454817626515,1.05623052886468,0.353141254938892,1.2287093593318,1.09594336059871,22.1094615987751,0.76119772045587,0.190577287484458,0.861631471954238,0.670603833952198,0.803122380405499],
  log2dur: [2.0,4.58496250072116,4.58496250072116,4.58496250072116,4.58496250072116,4.58496250072116,3.0,4.0,4.0,4.58496250072116,4.58496250072116,0.0,0.0],
};

test('the higher of two REML maxima is reported', () => {
  const f = C.fit({ yi: d.yi, vi: d.vi, columns: { study: d.study, cid: d.cid }, terms: ['study/cid'], mods: { log2dur: d.log2dur }, profile: false });
  assert.ok(Math.abs(f.logLik - -23.0212) < 5e-4, String(f.logLik));
  assert.ok(Math.abs(f.beta[1] - 0.137) < 5e-4, String(f.beta[1]));
  assert.ok(Math.abs(f.sigma2[0] - 0.870) < 1e-3, String(f.sigma2[0]));
});
