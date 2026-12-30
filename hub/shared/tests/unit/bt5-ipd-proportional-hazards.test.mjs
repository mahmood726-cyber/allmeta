// IPD-Meta-Pro proportional hazards: Grambsch-Therneau score test (Beyond-R 25 and the toolbar's PH Assumption).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const app = fileURLToPath(new URL('../../../../IPD-Meta-Pro/', import.meta.url));
process.env.IPD_TEST_PAGE = process.env.IPD_TEST_PAGE || path.join(app, 'ipd-meta-pro.html');
const { page } = createRequire(import.meta.url)(path.join(app, 'tests', 'lane-harness.cjs'));
const p = page();
const call = (code, data) => { p.sandbox.__d = data; return JSON.parse(p.run(`JSON.stringify(${code})`)); };

// Two trials, 40 + 40 patients, times at exponential quantiles, follow-up stops at 30.
// T1: hazards exactly proportional (ratio 0.3). T2: they are not (Weibull shape 0.5 against 1).
const trial = (study, treated) => [0, 1].flatMap(arm => Array.from({ length: 40 }, (_, i) => {
  const c = -Math.log(1 - (i + 0.5) / 40);
  const t = Number((arm ? treated(c) : c * 10).toFixed(2));
  return { study, treatment: arm ? 'Treatment' : 'Control', time: Math.min(t, 30), event: t > 30 ? 0 : 1, arm };
}));
const t1 = trial('T1', c => Number((c * 10).toFixed(2)) / 0.3), t2 = trial('T2', c => c * c * 10);
const near = (a, b, what) => assert.ok(typeof a === 'number' && Math.abs(a - b) < 2e-3 * Math.max(1, Math.abs(b)), `${what}: ${a}, R gives ${b}`);
const ph = (rows, strata) => call(`AdvancedSurvival.testPHAssumption(__d.map(r => r.time), __d.map(r => r.event), __d.map(r => r.arm)${strata ? ', __d.map(r => r.study)' : ''})`, rows);

test('the test agrees with R (chi-square, slope and p), alone and stratified by trial', () => {
  // R: second derivatives of the Efron partial likelihood with x and x * (1 - KM(t-)), as survival::cox.zph does
  for (const [rows, chi, slope, p, s] of [[t1, 0.0131691, 0.1415747, 0.9086379], [t2, 9.3643633, -2.8964617, 0.0022124], [[...t1, ...t2], 7.5600958, -2.1097367, 0.0059675, true]]) {
    const r = ph(rows, s);
    near(r.chiSquare, chi, 'chi-square');
    near(r.slope, slope, 'slope');
    near(r.pValue, p, 'p');
  }
});

test('proportional hazards with a strong effect are not reported as a violation', () => {
  const r = ph(t1);
  assert.equal(r.phHolds, true);
  assert.match(r.interpretation, /No clear evidence/);
});

test('button 25 runs the test in each trial and never recommends the HR on the strength of an untested assumption', () => {
  const studies = [t1, t2].map((rows, i) => { const r = ph(rows); return { study: 'T' + (i + 1), nEvents: r.nEvents, ph_chisq: r.chiSquare, ph_p: r.pValue, ph_slope: r.slope, logrank_p: 0.5, wilcoxon_p: 0.5 }; });
  const r = call('BeyondR40.nonPHDetection(__d)', studies);
  near(r.overall.anyTrial.chiSquare, 9.3775325, 'summed chi-square');
  assert.match(r.overallAssessment, /^Evidence of non-proportional/);
  const none = call('BeyondR40.nonPHDetection(__d)', studies.map(({ study, logrank_p, wilcoxon_p }) => ({ study, logrank_p, wilcoxon_p })));
  assert.ok(none.error);
});

test('the table behind button 25 carries the test result for word-labelled arms', () => {
  const rows = [...t1, ...t2].map(({ arm, ...r }) => r);
  const s = call(`buildValidatedSurvivalFeatureBundle(__d, { studyVar: 'study' })`, rows).studies;
  near(s.find(x => x.study === 'T2').ph_p, 0.0022124, 'T2 p');
});
