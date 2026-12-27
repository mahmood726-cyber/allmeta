// Run from the repository root: node --test extract/tests/sample-size-screened-assigned.test.mjs
// "Screened and randomly assigned", "screened, consented and randomised" and "screened and treated" name the sample,
// like "screened and randomised" (Claude API review of #945 @227c33a1).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('    function num(s)'), end = html.indexOf('    // ---- event counts');
const ctx = vm.createContext({});
vm.runInContext(html.slice(start, end) + '\nthis.extractSampleSizes = extractSampleSizes;', ctx);
const ss = t => JSON.parse(JSON.stringify(ctx.extractSampleSizes(t)));

test('screened and then assigned, consented or treated keeps the count', () => {
  assert.deepEqual(ss('All 240 patients were screened and randomly assigned (n=120 per group).'), { total: 240, perArm: [120] });
  assert.equal(ss('A total of 312 patients were screened, consented and randomised.').total, 312);
  assert.equal(ss('In all, 150 participants were screened, and enrolled in the trial.').total, 150);
  assert.equal(ss('Overall 96 patients were screened and assigned to treatment.').total, 96);
});

test('controls: a screening count is still not the sample', () => {
  assert.equal(ss('We screened 6,152 patients, of whom 4,744 patients were randomly assigned.').total, 4744);
  assert.equal(ss('Patients (n=600) were screened for eligibility; 412 patients were randomised.').total, 412);
  assert.equal(ss('A total of 900 patients were screened and 300 participants were randomized.').total, 300);
});

// In a screening or diagnostic study the screened cohort is the sample: with no randomised, assigned, allocated,
// enrolled, included or recruited count in the text, a screened count stays N, as on main (Fable review of #945 @07e53cbc).
test('screening studies: the screened cohort is N when no trial count follows', () => {
  assert.equal(ss('5432 women were screened using HPV testing, of whom 312 women tested positive.').total, 5432);
  assert.equal(ss('A total of 1200 participants were screened with low-dose CT.').total, 1200);
  assert.equal(ss('In total 850 patients were screened by ultrasound and 120 had the condition.').total, 850);
  assert.equal(ss('Women (n=2400) were screened for cervical cancer.').total, 2400);
});

// The screened cohort is dropped only when the text gives a trial COUNT (a number with randomised, assigned, allocated,
// enrolled, included or recruited); a trial word alone, or "including 812 women" (a subgroup), keeps main's N
// (Claude API review of #945 @aecbf2b5).
test('screening studies: a trial word without a trial count keeps the screened N', () => {
  assert.equal(ss('Women were recruited from 12 primary care clinics. 5432 women were screened using HPV testing.').total, 5432);
  assert.equal(ss('In this cohort, 5432 women were screened with HPV testing, including 812 women aged over 50.').total, 5432);
  assert.equal(ss('Overall 3,200 adults were screened with the PHQ-9, including 410 adults with diabetes.').total, 3200);
  assert.equal(ss('5432 women were screened using HPV testing; the study included women aged 30 to 65 years.').total, 5432);
  // controls: a real trial count still wins over the screened count
  assert.equal(ss('We screened 6,152 patients, of whom 4,744 patients were randomly assigned.').total, 4744);
  assert.equal(ss('A total of 900 patients were screened and the trial enrolled 300 participants.').total, 300);
});

// A per-arm "(n=120 per group)" is not a trial total, so it does not set aside a screened count that main read as N
// (Claude API review of #945 @407af7c9).
test('screened <where/how> and randomized (n=… per group) keeps the total', () => {
  assert.equal(ss('All 240 patients were screened in the emergency department and randomized (n=120 per group).').total, 240);
  assert.equal(ss('Patients (n=240) were screened by telephone and randomized (n=120 per group).').total, 240);
  assert.equal(ss('A total of 240 patients were screened in primary care and randomised (n=120 per arm).').total, 240);
  assert.equal(ss('All 240 patients were screened for eligibility and then randomized (n=120 per group).').total, 240);
  // control: a trial total still sets the screened count aside
  assert.equal(ss('Patients (n=600) were screened for eligibility; 412 patients were randomised (n=206 per group).').total, 412);
});
