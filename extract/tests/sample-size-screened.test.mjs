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
  // No count of randomised patients is named here, so the field is left empty rather than 6152.
  assert.equal(total('We screened 6,152 patients, of whom 4,744 were randomly assigned to dapagliflozin or placebo.'), null);
  assert.equal(total('We screened 6,152 patients, of whom 4,744 patients were randomly assigned.'), 4744);
  assert.equal(total('Of 3,412 patients assessed for eligibility, 1,124 patients were randomized.'), 1124);
  assert.equal(total('A total of 2,900 patients were screened and 1,200 participants underwent randomization.'), 1200);
});

test('control: an ordinary sample size is still read', () => {
  assert.equal(total('In this trial, 4,744 patients were randomized (n=2,373 and n=2,371).'), 4744);
  assert.deepEqual([...ctx.extractSampleSizes('In this trial, 4,744 patients were randomized (n=2,373 and n=2,371).').perArm], [2373, 2371]);
});
