// IPD-Meta-Pro: arms coded 1 and 2 do not say which one is the control, so the page must ask instead of guessing.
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

const rows = codes => ['A', 'B', 'C'].flatMap((study, s) => Array.from({ length: 24 }, (_, i) => ({ study, treatment: codes[i % 2], event: 20 + s + 3 * (i % 2) + Math.sin(i) })));

test('arms coded 1 and 2 are refused with a reason', () => {
  for (const codes of [[1, 2], [2, 1], ['1', '2']]) {
    const m = call(`ipdResolveBinaryArmMapping(__d, 'treatment')`, rows(codes));
    assert.match(m.error || '', /ambiguous.*0 = control, 1 = treatment/, JSON.stringify(m));
  }
  const out = p.analyse(rows([1, 2]), 'continuous');
  assert.equal(out.results, null);
});

test('0/1, words and one known label still work', () => {
  for (const [codes, control] of [[[0, 1], 0], [[1, 0], 0], [['Control', 'Treatment'], 'Control'], [['1', 'Placebo'], 'Placebo'], [[0, 2], 0]]) {
    const m = call(`ipdResolveBinaryArmMapping(__d, 'treatment')`, rows(codes));
    assert.equal(m.error, undefined);
    assert.equal(m.controlValue, control);
  }
  const out = p.analyse(rows([0, 1]), 'continuous');
  assert.ok(out.results.pooled.pooled > 2);
});
