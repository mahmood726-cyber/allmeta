// Run from the repository root: node --test extract/tests/sample-size-eligibility-randomized.test.mjs
// "Assessed / screened for eligibility and randomized (or included)" in one clause names the sample, like
// "screened and randomised"; main reads N=240 for these (Codex review of #945 @f5967e34, blocker 1).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('    function num(s)'), end = html.indexOf('    // ---- event counts');
const ctx = vm.createContext({});
vm.runInContext(html.slice(start, end) + '\nthis.extractSampleSizes = extractSampleSizes;', ctx);
const ss = t => JSON.parse(JSON.stringify(ctx.extractSampleSizes(t)));

test('eligibility wording followed by randomized/included in the same clause keeps the count', () => {
  assert.deepEqual(ss('All 240 patients were assessed for eligibility and randomized (n=120 per group).'), { total: 240, perArm: [120] });
  assert.deepEqual(ss('Patients (n=240) were assessed for eligibility and randomized (n=120 per group).'), { total: 240, perArm: [120] });
  assert.deepEqual(ss('All 240 patients were screened for eligibility and randomized (n=120 per group).'), { total: 240, perArm: [120] });
  assert.deepEqual(ss('Patients (n=240) were screened for eligibility and included (n=120 per group).'), { total: 240, perArm: [120] });
});

test('controls: a screening count followed by a separately counted sample is still not N', () => {
  assert.equal(ss('We screened 6,152 patients, of whom 4,744 patients were randomly assigned.').total, 4744);
  assert.equal(ss('Patients (n=600) were screened for eligibility; 412 patients were randomised.').total, 412);
  assert.equal(ss('A total of 900 patients were assessed for eligibility and 300 participants were randomized.').total, 300);
  assert.equal(ss('Patients (n=900) were assessed for eligibility and 300 participants were randomized.').total, 300);
  assert.equal(ss('A total of 900 patients were screened for eligibility and 300 participants were randomized.').total, 300);
});
