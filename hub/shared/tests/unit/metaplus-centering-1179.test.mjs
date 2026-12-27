import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../../../../shared/metaplus.js');
// Saved BCG source observations (metafor::escalc RR, rounded to five decimals).
const r = require('../../../../metaplus-ma/validate/metaplus-reference.json').fits
  .find(r => r.case === 'mod2' && r.random === 'mixture');
const close = (a, b, label) => assert.ok(Math.abs(a - b) < 1e-6, `${label}: ${a} vs ${b}`);

test('mixture moderator profile limits are invariant to latitude centering', () => {
  const fits = [0, 40].map(shift => M.fit(r.yi, r.sei, { random: 'mixture', X: [r.mods.map(x => x - shift)] }));
  close(fits[0].coef[1], fits[1].coef[1], 'slope');
  close(fits[0].ll, fits[1].ll, 'log likelihood');
  const cis = fits.map(m => M.profileCI(m, 1, 0.95));
  console.log('BCG mixture slope intervals:', cis);
  for (const key of ['lb', 'ub']) close(cis[0][key], cis[1][key], key);
  // Independent base-R constrained mixture likelihood optimization (review #1179).
  for (const ci of cis) {
    close(ci.lb, -0.04373640618, 'R lower limit');
    close(ci.ub, -0.01542716781, 'R upper limit');
  }
  for (let i = 0; i < fits.length; i++) for (const endpoint of [cis[i].lb, cis[i].ub]) {
    close(2 * (fits[i].ll - M.profileLL(fits[i], 1, endpoint).ll), 3.841458820694124, 'endpoint deviance');
  }
});
