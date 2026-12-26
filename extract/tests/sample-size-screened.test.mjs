// Run from the repository root: node --test extract/tests/sample-size-screened.test.mjs
// The sample size is the number randomised or analysed, not the number screened.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('    function num(s)');
const end = html.indexOf('    // ---- event counts');
assert.ok(start > 0 && end > start, 'extractor markers');
const ctx = vm.createContext({});
vm.runInContext(html.slice(start, end) + '\nthis.extractSampleSizes = extractSampleSizes;', ctx);
const total = t => ctx.extractSampleSizes(t).total;

test('patients screened or assessed for eligibility are not the sample size', () => {
  // The randomised count is in the text, without a noun after it: it is N, not the 6152 screened and not empty.
  assert.equal(total('We screened 6,152 patients, of whom 4,744 were randomly assigned to dapagliflozin or placebo.'), 4744);
  assert.equal(total('We screened 6,152 patients, of whom 4,744 patients were randomly assigned.'), 4744);
  assert.equal(total('Of 3,412 patients assessed for eligibility, 1,124 patients were randomized.'), 1124);
  assert.equal(total('A total of 2,900 patients were screened and 1,200 participants underwent randomization.'), 1200);
});

test('control: an ordinary sample size is still read', () => {
  assert.equal(total('In this trial, 4,744 patients were randomized (n=2,373 and n=2,371).'), 4744);
  assert.deepEqual([...ctx.extractSampleSizes('In this trial, 4,744 patients were randomized (n=2,373 and n=2,371).').perArm], [2373, 2371]);
});

test('patients assessed at follow-up are the sample, not a screening count', () => {
  assert.equal(total('All 240 patients were assessed at 12 months (n=120 in each group).'), 240);
  assert.equal(total('In all, 1,000 patients were approached for eligibility and 400 patients were randomized.'), 400);
});

test('a screened count written as n= is not the sample size', () => {
  assert.equal(total('Patients were screened for eligibility (n=6152); 4744 patients were randomized.'), 4744);
  assert.equal(total('Assessed for eligibility (n=812). Randomised (n=400): n=200 and n=200.'), 400);
});

test('fourth round: screened-and-included keeps N; other screening wordings are not N', () => {
  assert.equal(total('Patients were screened and included (n=240; n=120 per group).'), 240);
  assert.equal(total('We screened a total of 600 patients; 240 patients were randomized.'), 240);
  assert.equal(total('Patients (n=600) were screened for eligibility; 240 patients were randomized.'), 240);
});

test('fifth round: "screened and included" keeps N; CONSORT "assessed ... for eligibility/inclusion" is not N', () => {
  assert.equal(total('All 240 patients were screened and included (n=120 per group).'), 240);
  assert.equal(total('We assessed a total of 600 patients for eligibility; 240 patients were randomized.'), 240);
  assert.equal(total('Assessed for inclusion (n=600); randomized (n=240).'), 240);
});

test('sixth round: "(n=240) were screened and included" keeps N', () => {
  assert.equal(total('Patients (n=240) were screened and included (n=120 per group).'), 240);
  // control: screened only, still not N
  assert.equal(total('Patients (n=600) were screened; 240 patients were randomized.'), 240);
});

test('seventh round: "screened, randomized and treated" keeps N (main read 240 too)', () => {
  assert.equal(total('All 240 patients were screened, randomized and treated (n=120 per group).'), 240);
  assert.equal(total('Patients (n=240) were screened, randomized and treated (n=120 per group).'), 240);
  // control: a count after the comma is still the screening split
  assert.equal(total('Of 812 patients screened, 400 patients were randomized.'), 400);
});

test('Codex r8: patients screened for adverse events or at follow-up are still the sample (main reads 240)', () => {
  assert.equal(total('Patients (n=240) were screened for adverse events at each follow-up (n=120 per group).'), 240);
  assert.equal(total('All 240 patients were screened for adverse events at each visit.'), 240);
  assert.equal(total('Patients screened for adverse events (n=240) at each follow-up.'), 240);
  // control: eligibility screening is still not the sample
  assert.equal(total('Patients (n=600) were screened for eligibility; 240 patients were randomized.'), 240);
});
