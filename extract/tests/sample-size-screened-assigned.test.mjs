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
