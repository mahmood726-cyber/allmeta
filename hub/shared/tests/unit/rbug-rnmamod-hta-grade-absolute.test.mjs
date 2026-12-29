// HTA Pro GRADE automation (HTA/src/engine/gradeAutomation.js): absolute effect per 1000 in the summary of findings.
// The R package rnmamod 0.5.1 (league_table_absolute_user) puts risk ratios and risk differences through the odds
// ratio formula. The page's engine had the same kind of mistake: every measure was multiplied by the baseline risk as
// if it were a risk ratio.
// Expected values: closed form, p = baseline risk. RR: p*RR - p. OR: p*OR/(1-p+p*OR) - p. HR: 1-(1-p)^HR - p. RD: RD.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadHTA, CORE } from './_hta_load.mjs';

const { GRADEAutomationEngine } = loadHTA([...CORE, 'engine/gradeAutomation.js'], ['GRADEAutomationEngine'], {});
const abs = (measure, estimate, controlRate) => new GRADEAutomationEngine()._formatAbsoluteEffect({ measure, estimate, controlRate }, 'beneficial');

test('absolute effect per 1000 uses the formula of the measure', () => {
  assert.equal(abs('RR', 0.75, 0.4), '100 fewer per 1000');
  assert.equal(abs('OR', 2, 0.4), '171 more per 1000');            // 0.8/1.4 - 0.4 = 0.1714
  assert.equal(abs('Odds ratio', 0.5, 0.2), '89 fewer per 1000');  // 0.1/0.9 - 0.2 = -0.0889
  assert.equal(abs('HR', 0.5, 0.4), '175 fewer per 1000');         // 1 - sqrt(0.6) - 0.4 = -0.1746
  assert.equal(abs('RD', -0.05, 0.4), '50 fewer per 1000');
});

test('no absolute risk for a mean difference, a log ratio, an unnamed measure or an impossible risk', () => {
  for (const m of ['MD', 'SMD', 'logOR', '', undefined]) assert.equal(abs(m, 0.5, 0.4), null, String(m));
  assert.equal(abs('RR', 0.5, 1.4), null);
  assert.equal(abs('RR', 4, 0.4), null);     // 160% risk
  assert.equal(abs('OR', -0.7, 0.4), null);  // a ratio cannot be negative
});
