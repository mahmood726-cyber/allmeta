// Run from the repository root: node --test extract/tests/sample-size-age-not-trial-count.test.mjs
// An age, a duration or a threshold before "were enrolled / recruited / included" is not a trial count, so it does
// not set aside the screened cohort of a screening study: main read these as N (Claude API review of #945 @841a2010).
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

test('an age range before "were enrolled/recruited/included" keeps the screened N', () => {
  assert.equal(ss('Women aged 30 to 65 years were enrolled; 5432 women were screened using HPV testing, of whom 312 women tested positive.').total, 5432);
  assert.equal(ss('A total of 1200 participants were screened with low-dose CT. Adults aged 55 to 74 years were recruited.').total, 1200);
  assert.equal(ss('Adults aged 50-75 years were included. 9000 individuals were screened by FIT; 450 individuals had a positive test.').total, 9000);
  assert.equal(ss('Women aged 65 years were enrolled; 5432 women were screened using HPV testing.').total, 5432);
});

test('an age or score threshold, a year or a duration is not a trial count either', () => {
  assert.equal(ss('Adults aged 65 or older were enrolled; 5432 adults were screened with spirometry.').total, 5432);
  assert.equal(ss('Smokers over 50 were recruited; 1200 participants were screened with low-dose CT.').total, 1200);
  assert.equal(ss('Those aged 40 to 69 were included. In total 3,200 adults were screened with the PHQ-9.').total, 3200);
  assert.equal(ss('Women attending in 2019 were included; 5432 women were screened using HPV testing.').total, 5432);
  assert.equal(ss('Clinics open for 12 months were included; 5432 women were screened using HPV testing.').total, 5432);
  assert.equal(ss('Women registered before 2015 were included; 5432 women were screened using HPV testing.').total, 5432);
});

test('controls: a trial count still sets the screened count aside', () => {
  assert.equal(ss('We screened 6,152 patients, of whom 4,744 patients were randomly assigned.').total, 4744);
  assert.equal(ss('Patients (n=600) were screened for eligibility; 412 patients were randomised.').total, 412);
  assert.equal(ss('Adults aged 55 to 74 years were recruited. Of 1200 participants screened, 800 participants were enrolled.').total, 800);
  assert.equal(ss('A total of 900 patients were screened and the trial enrolled 300 participants.').total, 300);
});
