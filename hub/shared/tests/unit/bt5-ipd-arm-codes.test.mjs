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

// 240 patients; the treatment lowers the outcome by 3 when x > 0 and does nothing otherwise
const forest = codes => {
  const data = Array.from({ length: 240 }, (_, i) => ({ study: 'T' + (i % 4), arm: codes[(i >> 2) % 2], x: Math.sin(i * 1.3), z: Math.cos(i * 2.1), y: Number((10 - 3 * ((i >> 2) % 2) * (Math.sin(i * 1.3) > 0 ? 1 : 0) + 0.2 * Math.cos(i * 0.7)).toFixed(3)) }));
  const values = { varStudy: 'study', varTreatment: 'arm', varEvent: 'y', varTime: '', outcomeType: 'continuous' };
  const get = p.document.getElementById;
  p.document.getElementById = id => id in values ? { value: values[id] } : get(id);
  try {
    return call(`(() => {
      APP.data = __d; __notes = [];
      const later = setTimeout, show = displayRandomForestResults; let cates = null;
      setTimeout = f => f(); displayRandomForestResults = r => { cates = r.predictions.map(x => x.cate); };
      if (typeof SeededRNG !== 'undefined') SeededRNG.patchMathRandom(1);
      try { runRandomForestHeterogeneity(); } finally { setTimeout = later; displayRandomForestResults = show; if (typeof SeededRNG !== 'undefined') SeededRNG.restoreMathRandom(); }
      return { range: cates && [Math.min(...cates), Math.max(...cates)], notes: __notes.map(n => n[0]).join(' ') };
    })()`, data);
  } finally { p.document.getElementById = get; }
};

test('Random Forest Heterogeneity reads the arms as the main analysis does', () => {
  const coded = forest([0, 1]);
  assert.ok(coded.range[0] < -1.5, JSON.stringify(coded));
  assert.deepEqual(forest(['Control', 'Treatment']).range, coded.range); // was 0.0 to 0.0
  assert.deepEqual(forest(['PLACEBO', 'Aspirin']).range, coded.range);
  const refused = forest([1, 2]);
  assert.equal(refused.range, null);
  assert.match(refused.notes, /ambiguous/);
});
