// Pins from checking allmeta against a register of faults reported in the R package effectsize, class
// "interpretation labels and thresholds" (rows C095, C098, C056: a label at a cut-off that disagrees with the
// documented rule). correlation-ma does not show these specific faults on the tested inputs: the cut-offs are
// the published ones (Cohen 1988: |r| 0.10 / 0.30 / 0.50; Gignac & Szodorai 2016: 0.10 / 0.20 / 0.30), the
// lower bound is inclusive, the sign is ignored, and the sentence prints the same cut-offs it applies.
// (A label that contradicts the value as printed to 3 decimals, and a label for a non-correlation, are a
// separate fix with its own test: correlation-ma-benchmark-label-as-printed.test.mjs.)
import test from 'node:test';
import assert from 'node:assert/strict';
import P from '../../../../correlation-ma/plus-core.js';

test('benchmark cut-offs are the published ones', () => {
  assert.deepEqual(P.BENCHMARKS.cohen.cuts, [0.10, 0.30, 0.50]);
  assert.deepEqual(P.BENCHMARKS.gignac.cuts, [0.10, 0.20, 0.30]);
});

test('labels at and around each cut-off: lower bound inclusive, sign ignored', () => {
  const want = {
    cohen: [[0, 'very small'], [0.09, 'very small'], [0.1, 'small'], [0.29, 'small'], [0.3, 'medium'], [0.49, 'medium'], [0.5, 'large'], [1, 'large'], [-0.1, 'small'], [-0.3, 'medium'], [-0.5, 'large']],
    gignac: [[0.09, 'very small'], [0.1, 'small'], [0.19, 'small'], [0.2, 'typical'], [0.29, 'typical'], [0.3, 'large'], [-0.2, 'typical'], [-0.3, 'large']],
  };
  for (const bench of Object.keys(want)) for (const [r, label] of want[bench]) assert.equal(P.category(r, bench), label, bench + ' ' + r);
  assert.equal(P.category(0.1 + 0.2, 'cohen'), 'medium');   // 0.30000000000000004
});

test('the sentence names the benchmark, its source and the cut-offs it applied', () => {
  const cell = { applicable: true, ci_excludes_0: true, r: 0.35, r_lo: 0.31, r_hi: 0.39, k: 5, method: 'REML', test: 'z', p: 0.01, tau2: 0, i2: 0 };
  const c = P.plainLanguage(cell, { benchmark: 'cohen' }).summary, g = P.plainLanguage(cell, { benchmark: 'gignac' }).summary;
  assert.match(c, /r = 0\.350 .*a medium positive correlation by Cohen's conventional benchmarks \(Cohen 1988; \|r\| 0\.10 \/ 0\.30 \/ 0\.50\)\./);
  assert.match(g, /a large positive correlation by Gignac and Szodorai's benchmarks \(Gignac & Szodorai 2016; \|r\| 0\.10 \/ 0\.20 \/ 0\.30\)\./);
  const wide = P.plainLanguage({ ...cell, r_lo: 0.05, r_hi: 0.6 }, { benchmark: 'cohen' }).summary;
  assert.match(wide, /spans more than one benchmark category/);
});
