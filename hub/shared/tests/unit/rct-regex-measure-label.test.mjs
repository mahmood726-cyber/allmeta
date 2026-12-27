// rct-extractor offline engine: the measure printed beside an estimate must be the one the sentence names.
// The conjunction "or" was read as OR (odds ratio) and "hr" (hours) as HR, and "relative risk reduction of 15%"
// as a relative risk of 15. The sentences follow the usual NEJM/JAMA/Lancet wording; the right label is in the text.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const X = createRequire(import.meta.url)('../../../../shared/rct-regex-extract.js');
const got = t => X.extract(t).map(r => [r.effect_type, r.point_estimate, r.ci.lower, r.ci.upper]);

test('a hazard ratio for a composite "A or B" outcome is not an odds ratio', () => {
  assert.deepEqual(got('The hazard ratio for cardiovascular death or hospitalization for heart failure was 0.74 (95% CI, 0.65 to 0.85; P<0.001).'), [['HR', 0.74, 0.65, 0.85]]);
  assert.deepEqual(got('risk ratio for myocardial infarction, stroke, or death from any cause at one year, 0.88 (95% CI 0.79\u20130.98)'), [['RR', 0.88, 0.79, 0.98]]);
});

test('"or" without a named measure, and "hr" for hours, give no estimate', () => {
  assert.deepEqual(got('All-cause mortality or readmission, 0.83 (95% CI 0.71 to 0.97)'), []);
  assert.deepEqual(got('Weight change at 24 hr was 1.5 kg (95% CI 0.2 to 2.8)'), []);
});

test('a relative risk reduction in per cent is not a relative risk', () => {
  assert.deepEqual(got('a relative risk reduction of 15% (95% CI 3 to 26)'), []);
  assert.deepEqual(got('relative risk 0.85 (95% CI 0.74 to 0.97)'), [['RR', 0.85, 0.74, 0.97]]);
});

test('a longer connector never carries one measure over to the next one\u2019s number', () => {
  assert.deepEqual(got('The hazard ratio was not reported, and the odds ratio was 0.80 (95% CI 0.66 to 0.96)'), [['OR', 0.8, 0.66, 0.96]]);
  assert.deepEqual(got('mean difference not pooled; SMD 0.42 (95% CI 0.21 to 0.63)'), [['SMD', 0.42, 0.21, 0.63]]);
});

test('ordinary forms are unchanged', () => {
  assert.deepEqual(got('hazard ratio (HR) 0.74, 95% CI 0.65-0.85'), [['HR', 0.74, 0.65, 0.85]]);
  assert.equal(X.extract('hazard ratio (HR) 0.74, 95% CI 0.65-0.85')[0].confidence, 0.9);
  assert.deepEqual(got('The odds ratio was 1.34 [95% CI, 1.10 to 1.63]. The relative risk was 0.88 (95% CI 0.79\u20130.98).').sort(), [['OR', 1.34, 1.1, 1.63], ['RR', 0.88, 0.79, 0.98]]);
  assert.deepEqual(got('aHR 0.70 (95% CI, 0.60-0.82); IRR 0.80 (95% CI 0.66 to 0.96)').sort(), [['HR', 0.7, 0.6, 0.82], ['IRR', 0.8, 0.66, 0.96]]);
});

test('capitals: OR between two words is the conjunction', () => {
  assert.deepEqual(got('HAZARD RATIO FOR DEATH OR STROKE 0.80 (95% CI 0.70 TO 0.92)'), [['HR', 0.8, 0.7, 0.92]]);
  assert.deepEqual(got('OR FOR DEATH 0.80 (95% CI 0.70 to 0.92)'), [['OR', 0.8, 0.7, 0.92]]);
});
test('a risk that increased to a value is a relative risk; every wording of a reduction in per cent is not', () => {
  assert.deepEqual(got('the relative risk increased to 1.50 (95% CI 1.20 to 1.88)'), [['RR', 1.5, 1.2, 1.88]]);
  assert.deepEqual(got('relative risk (RR) reduction 25% (95% CI 10 to 38)'), []);
  assert.deepEqual(got('RR reduction 25% (95% CI 10 to 38)'), []);
});
test('a long connector that turns to another quantity gives no estimate', () => {
  assert.deepEqual(got('The hazard ratio in the treated group could not be estimated, whereas the average change in score was 3.1 (95% CI 1.2 to 5.0)'), []);
});

test('capitals: "OR INJURY" is the conjunction, "RR REDUCTION" is no relative risk, and "TO" separates the limits', () => {
  assert.deepEqual(got('HAZARD RATIO FOR DEATH OR INJURY 0.80 (95% CI 0.70 TO 0.92)'), [['HR', 0.8, 0.7, 0.92]]);
  assert.deepEqual(got('OR IN WOMEN 0.80 (95% CI 0.70 TO 0.92)'), [['OR', 0.8, 0.7, 0.92]]);
  for (const t of ['relative risk (RR) REDUCTION 15% (95% CI 3 to 26)', 'RR REDUCTION 15% (95% CI 3 to 26)', 'RELATIVE RISK REDUCTION 15% (95% CI 3 TO 26)', 'RR Reduction 0.15 (95% CI 0.03 to 0.26)']) assert.deepEqual(got(t), [], t);
});
test('a measure that was not estimated does not take the number of the next clause, and a number with a unit is no ratio', () => {
  assert.deepEqual(got('The hazard ratio could not be estimated, and the survival time was 15 months (95% CI 3 to 26)'), []);
  assert.deepEqual(got('The hazard ratio is given in the appendix of this report, and the survival score was 15 (95% CI 3 to 26)'), []);
  assert.deepEqual(got('The hazard ratio is in the table; time was 15 months (95% CI 3 to 26)'), []);
  assert.deepEqual(got('mean difference 15 months (95% CI 3 to 26)'), [['MD', 15, 3, 26]]);
});
test('results of one measure keep the order of the text, whether abbreviated or spelled out', () => {
  assert.deepEqual(got('Primary outcome: HR 0.74 (95% CI 0.65 to 0.85). Death: hazard ratio 0.82 (95% CI 0.69 to 0.98). Stroke: aHR 0.91 (95% CI 0.70 to 1.18).').map((r) => r[1]), [0.74, 0.82, 0.91]);
});
test('a missing measure does not take the next number, at any distance', () => {
  // the number of years after "; mean age was" came out as a hazard ratio of 65
  for (const t of ['The hazard ratio was not estimable; mean age was 65 (95% CI 60 to 70) years.', 'The hazard ratio could not be calculated, mean age 65 (95% CI 60 to 70)',
    'The hazard ratio was similar; median time 12 (95% CI 10 to 14) months', 'odds ratio not reported: 4.2 (95% CI 3.1 to 5.3)', 'The hazard ratio group: survival 15 (95% CI 12 to 19) months']) assert.deepEqual(got(t), [], t);
  assert.deepEqual(got('HR; 0.74 (95% CI 0.62-0.89)'), [['HR', 0.74, 0.62, 0.89]]);
  assert.deepEqual(got('MD, mean difference 1.6 (95% CI 0.4 to 2.8)'), [['MD', 1.6, 0.4, 2.8]]);
});
