// Lane absolute2, effectsize register classes K8, K11, K12 (a decision or label that ignores a direction or scale
// control; controls silently ignored): transportability, personalised-te, benefit-risk.
// Pins, through each page's own code, behaviour checked in Chromium on main 61e568a with the same inputs.
// References are exact: exp() of the analysis-scale limits; the null of a ratio is 1; SMAA weights are normalised.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { page } from './rbug-es-absolute2-helpers.mjs';

const require = createRequire(import.meta.url);
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

const TRIALS = 'T1, -0.22, 0.10, 20\nT2, -0.36, 0.12, 25\nT3, -0.51, 0.11, 30\nT4, -0.60, 0.10, 35\nT5, -0.80, 0.12, 40';
const transport = vals => { const t = page('transportability', Object.assign({ 'f-data': TRIALS, 'f-target': '30', 'f-log': false }, vals)); t.run(); return t.out('result'); };

test('transportability: the "log scale" switch back-transforms the estimate and both limits', () => {
  const lin = transport({}), rat = transport({ 'f-log': true });
  const num = s => s.match(/Transported to modifier = 30 (-?[\d.]+) 95% CI (-?[\d.]+) to (-?[\d.]+)/).slice(1).map(Number);
  const a = num(lin), b = num(rat);
  a.forEach((v, i) => near(b[i], Math.exp(v), 1.2e-3));   // both shown to 3 decimals
  assert.match(rat, /excludes the null/);                  // 0.522 to 0.711 is judged against 1, not 0
  assert.ok(b[1] > 0 && b[2] < 1);
});

test('transportability: a blank or non-numeric target is refused, not read as 0', () => {
  for (const v of ['', 'abc', '30%']) assert.equal(transport({ 'f-target': v }), 'Enter the target modifier value (x*).');
});

test('transportability: fewer than three trials are refused', () => {
  assert.match(transport({ 'f-data': 'T1, -0.22, 0.10, 20\nT2, -0.36, 0.12, 25' }), /Need ≥3 trials/);
});

const SUB = 'S1, young, -0.30, 0.020\nS2, young, -0.25, 0.025\nS3, old, -0.10, 0.018\nS4, old, -0.05, 0.022\nS5, old, -0.12, 0.02';
const predict = (who, src = SUB) => { const t = page('personalised-te', { src, 'f-predict': who }); t.run(); return { pred: t.out('pred'), overall: t.out('overall') }; };

test('personalised-te: a subgroup that was not observed is not silently matched; the fallback is named', () => {
  for (const who of ['elderly', 'Young']) {
    const s = predict(who).pred;
    assert.match(s, /subgroup not observed; overall mean/); assert.match(s, /prediction interval/); assert.match(s, /overall-fallback/);
  }
  const known = predict('young').pred;
  assert.match(known, /subgroup-shrunk/); assert.doesNotMatch(known, /not observed/);
});

test('personalised-te: a variance of 0 refuses the input and clears the prediction', () => {
  const r = predict('young', SUB.replace('0.020', '0'));
  assert.match(r.overall, /Input refused: line 1: yi must be finite and vi finite and > 0/);
  assert.match(r.pred, /No prediction/);
});

test('benefit-risk: the benefit|harm control decides the direction when no endpoints are entered', () => {
  const BR = require('../../../../shared/benefit-risk-v1.js');
  const treatments = [
    { name: 'A', perf: { eff: { mean: 0.6, se: 0.02 }, sae: { mean: 0.30, se: 0.02 } } },
    { name: 'B', perf: { eff: { mean: 0.6, se: 0.02 }, sae: { mean: 0.10, se: 0.02 } } },
  ];
  const run = type => BR.analyze({ criteria: [{ id: 'eff', name: 'Response', type: 'benefit', weight: 0.5 }, { id: 'sae', name: 'Serious AE', type, weight: 0.5 }], treatments, iterations: 4000, seed: 7 });
  const harm = run('harm'), ben = run('benefit');
  assert.equal(harm.ok, true); assert.equal(harm.smaa[0].name, 'B');   // fewer serious events wins
  assert.equal(ben.smaa[0].name, 'A');                                  // relabelled as a benefit, more wins
});

test('benefit-risk: negative and all-zero weights are reported, not used silently', () => {
  const P = require('../../../../benefit-risk/presentation.js');
  assert.match(P.weightWarning([{ weight: -1 }, { weight: 2 }]), /Negative weights were set to zero/);
  assert.match(P.weightWarning([{ weight: 0 }, { weight: 0 }]), /No positive weight: equal weights were used/);
  assert.equal(P.weightWarning([{ weight: 0.6 }, { weight: 0.4 }]), '');
});
