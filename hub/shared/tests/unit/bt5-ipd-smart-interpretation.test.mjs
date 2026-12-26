// IPD-Meta-Pro "Smart Interpret": the sentences must follow the interval, the direction and the scale of the result.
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

const smart = (config, est, lo, hi, extra = {}) => call('(APP.results = __d.r, APP.data = [], SmartInterpretation.generate(APP.results, __d.c))', {
  c: { confLevel: 0.95, reMethod: 'REML', ...config },
  r: {
    studies: [1, 2, 3, 4, 5].map(i => ({ study: 'T' + i, effect: est, se: 0.2, variance: 0.04 })),
    pooled: { pooled: est, se: (hi - lo) / 4, ci_lower: lo, ci_upper: hi, tau2: 0.04, I2: 10, k: 5 },
    ...extra,
  },
});
const OR = { outcomeType: 'binary', effectMeasure: 'OR' };
const HR = { outcomeType: 'survival', effectMeasure: 'HR' };
const MD = { outcomeType: 'continuous', effectMeasure: 'MD' };

test('an odds ratio is compared with 1, not 0', () => {
  // OR 0.61 (0.26 to 1.44): no clear effect. The page said "patients improved by 0.6 points".
  const s = smart(OR, Math.log(0.61), Math.log(0.26), Math.log(1.44));
  assert.match(s.patientFriendly, /doesn't clearly show/);
  assert.doesNotMatch(s.patientFriendly, /points/);
  assert.match(s.tweetSummary, / \? #/);
  const h = smart(OR, Math.log(1.8), Math.log(1.3), Math.log(2.5));
  assert.match(h.patientFriendly, /more common.*80% higher/);
  assert.match(h.tweetSummary, / ✓ #/);
});

test('a hazard ratio above 1 is never called a benefit or a reason to treat', () => {
  const s = smart(HR, Math.log(1.6), Math.log(1.3), Math.log(1.97));
  const t = JSON.stringify(s);
  assert.doesNotMatch(t, /benefit|risk reduction|supports treatment use/i);
  assert.equal(s.clinicalSignificance.level, 'Large increase in hazard');
  assert.match(s.implications.practice.join(' '), /evidence against use/);
});

test('a result whose interval includes no difference is not graded as a clinical benefit', () => {
  const s = smart(HR, Math.log(0.73), Math.log(0.52), Math.log(1.03));
  assert.equal(s.clinicalSignificance.level, 'Not graded');
  assert.match(smart(HR, Math.log(0.6), Math.log(0.5), Math.log(0.7)).clinicalSignificance.level, /^Large reduction/);
});

test('a mean difference is not read as standard deviations, and its unit does not change the certainty', () => {
  const s = smart(MD, -3, -5, -1);
  assert.doesNotMatch(JSON.stringify(s), / SD\b/);
  const small = smart(MD, -0.003, -0.005, -0.001);
  assert.equal(s.certaintyOfEvidence.overall, small.certaintyOfEvidence.overall);
  assert.doesNotMatch(s.patientFriendly, /improved/);
  assert.match(s.patientFriendly, /3\.0 points lower/);
});

test('the prediction interval sentence gives the saved prediction interval, not plus or minus tau', () => {
  const s = smart(HR, -0.3126, -0.6517, 0.0264, { pi: { lower: -0.7941, upper: 0.1697 } });
  assert.match(s.heterogeneityInterpretation.explanation, /prediction interval.*0\.45 to 1\.18/);
  assert.doesNotMatch(s.heterogeneityInterpretation.explanation, /±/);
  assert.doesNotMatch(smart(HR, -0.3, -0.6, 0.02).heterogeneityInterpretation.explanation, /prediction interval/);
});

test('the interval is labelled with the level that was chosen', () => {
  assert.match(smart({ ...HR, confLevel: 0.9 }, -0.3, -0.5, -0.1).summary, /90% CI/);
});
