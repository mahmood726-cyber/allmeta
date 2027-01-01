// Input sweep r5: a Total / Overall / Pooled line under the data was analysed as one more study, silently (pooled 0.219 -> 0.280 in the run that found it).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const A = require('../../../../shared/analyse-my-data.js');
const EX = require('../../../../analyse-my-data/examples.js');
const codes = (text) => { const t = A.parseTable(text), d = A.detect(t); return A.validate(t, d); };

test('a Total/Overall/Pooled/Subtotal row is named as a likely summary line, with its row number', () => {
  for (const [label, n] of [['Total', 5], ['Overall', 5], ['Pooled', 5], ['Subtotal', 5], ['Total (95% CI)', 5], ['Overall effect', 5], ['Random effects model', 5]]) {
    const f = codes(`study\tyi\tse\nA\t0.2\t0.1\nB\t0.3\t0.2\nC\t0.4\t0.15\n${label}\t0.29\t0.07`).filter((x) => x.code === 'SUMMARY_ROW');
    assert.equal(f.length, 1, label);
    assert.deepEqual([...f[0].rows], [4], label);
    assert.equal(f[0].severity, 'warn', 'a warning, not a refusal: the analysis is unchanged');
    assert.match(f[0].msg, /counted twice/);
  }
});
test('ordinary study names, including ones that merely contain these words, raise nothing', () => {
  for (const label of ['Smith 2020', 'Totality trial', 'Overall Survival Study 2019', 'Pooled Analysis of Trials X', 'Combinedrug-2', 'Mean 2018']) {
    const f = codes(`study\tyi\tse\nA\t0.2\t0.1\nB\t0.3\t0.2\nC\t0.4\t0.15\n${label}\t0.29\t0.07`).filter((x) => x.code === 'SUMMARY_ROW');
    assert.equal(f.length, 0, label);
  }
});
test('none of the built-in examples is flagged', () => {
  for (const [k, v] of Object.entries(EX)) {
    const t = A.parseTable(v.text), d = A.detect(t);
    if (!d.type) continue;
    assert.equal(A.validate(t, d).filter((x) => x.code === 'SUMMARY_ROW').length, 0, k);
  }
});
test('the numbers are unchanged: the row is still analysed (the warning is the only difference)', () => {
  const text = 'study\tyi\tse\nA\t0.2\t0.1\nB\t0.3\t0.2\nC\t0.4\t0.15\nTotal\t0.29\t0.07';
  const t = A.parseTable(text), d = A.detect(t), fx = A.toEffects(t, d, {});
  assert.equal(fx.studies.length, 4);
});
