// Run from the repository root: node --test extract/tests/sample-size-trial-count-is-n.test.mjs
// When a trial count sets the screened count aside, that trial count is the sample size, also when no noun follows it
// ("4744 were randomly assigned"). Without it the largest arm became the total and one arm was lost
// (Claude API review of #945 @841a2010).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('    function num(s)'), end = html.indexOf('    // ---- event counts');
assert.ok(start > 0 && end > start, 'extractor markers');
const ctx = vm.createContext({});
vm.runInContext(html.slice(start, end) + '\nthis.extractSampleSizes = extractSampleSizes;', ctx);
const ss = t => JSON.parse(JSON.stringify(ctx.extractSampleSizes(t)));

test('the CONSORT sentence: the randomised count is the total and both arms are kept', () => {
  assert.deepEqual(ss('Of 6152 patients screened, 4744 were randomly assigned to dapagliflozin (n=2373) or placebo (n=2371).'),
    { total: 4744, perArm: [2373, 2371] });
  assert.deepEqual(ss('A total of 6152 patients were screened; 4744 were enrolled and randomly assigned to receive dapagliflozin (n=2373) or placebo (n=2371).'),
    { total: 4744, perArm: [2373, 2371] });
  assert.deepEqual(ss('Of 812 patients assessed for eligibility, 400 underwent randomization (n=200 per group).'), { total: 400, perArm: [200] });
});

test('a randomised count without a noun is read instead of leaving N empty', () => {
  assert.equal(ss('We screened 6,152 patients, of whom 4,744 were randomly assigned to dapagliflozin or placebo.').total, 4744);
  assert.equal(ss('Patients (n=600) were screened for eligibility; 412 were then randomised.').total, 412);
});

test('controls: an age, a year or a number above the screened count does not become N', () => {
  assert.equal(ss('Women aged 30 to 65 years were enrolled; 5432 women were screened using HPV testing, of whom 312 women tested positive.').total, 5432);
  assert.equal(ss('Of 812 patients screened, 400 patients were randomized; those aged 65 or older were included.').total, 400);
  assert.equal(ss('Of 812 patients screened, 400 patients were randomized. Sites opening after 2019 were included.').total, 400);
  assert.equal(ss('Of 812 patients screened, 400 patients were randomized; all 2019 were included in the registry.').total, 400);
  // no screened count in the text: read as on main
  assert.deepEqual(ss('In this trial, 4,744 patients were randomized (n=2,373 and n=2,371).'), { total: 4744, perArm: [2373, 2371] });
  assert.equal(ss('All 240 patients were screened in the emergency department and randomized (n=120 per group).').total, 240);
});
